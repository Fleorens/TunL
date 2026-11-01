import { useEffect, useRef, useState } from "react";
import "@xterm/xterm/css/xterm.css";
import { useSettings } from "@/features/settings/store";
import { trackPasteMode } from "@/features/terminal/paste-mode";
import type { TerminalPort } from "@/features/terminal/port";
import { type TerminalKeyAction, zoomFontSize } from "@/features/terminal/terminal-keys";
import { resolveTerminalTheme } from "@/features/terminal/themes";
import { useXterm } from "@/features/terminal/use-xterm";
import { writeClipboardText } from "@/lib/clipboard";
import { notifyError } from "@/lib/errors";
import { useResolvedTheme } from "@/lib/theme";
import { TerminalMenu } from "./TerminalMenu";
import { TerminalSearch } from "./TerminalSearch";

// The session reclaims focus when it opens (see the effect below). This guard decides whether the
// focus currently sits in a field the user deliberately filled during the connection
// (e.g. #sidebar-filter) and outside the terminal: if so, we must not steal it back. The xterm
// helper textarea lives inside the terminal, so it does not count as an external field.
function isExternalFieldFocus(active: Element | null, terminal: Element | null): boolean {
  if (!active) return false;
  const isField =
    active.nodeName === "INPUT" ||
    active.nodeName === "TEXTAREA" ||
    active.getAttribute("contenteditable") !== null;
  if (!isField) return false;
  return !(terminal && (terminal === active || terminal.contains(active)));
}

/**
 * The terminal itself, speaking to a port (T21 will wire it to `ipc.sshOpen`; the gallery wires it
 * to a local echo). It owns the xterm instance through `useXterm`, the per-terminal zoom, and the
 * search panel.
 */
export function TerminalView({
  port,
  sessionId,
  active,
  connected = false,
}: {
  port: TerminalPort;
  /** This terminal's tab, for the right-click "Saved commands". `undefined` for the dev gallery. */
  sessionId?: string;
  active: boolean;
  connected?: boolean;
}) {
  const resolvedTheme = useResolvedTheme();
  const terminal = useSettings((state) => state.settings?.terminal);
  const baseFontSize = terminal?.fontSize ?? 13;
  const [fontSize, setFontSize] = useState(baseFontSize);
  const [searchOpen, setSearchOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // A new global size (or the settings loading after mount) resets this terminal's own zoom.
  useEffect(() => {
    setFontSize(baseFontSize);
  }, [baseFontSize]);

  const { term, search, paste } = useXterm({
    port,
    containerRef,
    settings: terminal ?? null,
    resolvedTheme,
    fontSize,
    active,
    onAction: (action: TerminalKeyAction) => {
      switch (action) {
        case "copy": {
          const selection = term?.getSelection() ?? "";
          if (selection.length > 0) {
            writeClipboardText(selection).catch(notifyError);
          }
          break;
        }
        case "paste":
          paste();
          break;
        case "search":
          setSearchOpen(true);
          break;
        case "zoomIn":
          setFontSize((current) => zoomFontSize(current, "in", baseFontSize));
          break;
        case "zoomOut":
          setFontSize((current) => zoomFontSize(current, "out", baseFontSize));
          break;
        case "zoomReset":
          setFontSize((current) => zoomFontSize(current, "reset", baseFontSize));
          break;
      }
    },
  });

  // The terminal right-click menu's Copy/Paste (T61b), doing exactly what Ctrl+Shift+C and Ctrl+Shift+V do.
  const copySelection = () => {
    const selection = term?.getSelection() ?? "";
    if (selection.length > 0) void writeClipboardText(selection).catch(notifyError);
  };
  const hasSelection = () => (term?.getSelection()?.length ?? 0) > 0;
  const focusTerminal = () => term?.textarea?.focus();

  // Track this terminal's bracketed-paste mode (T61b): read it from the live xterm instance, so a multi-line
  // snippet can be sent without the shell running each line. Stopped on unmount.
  useEffect(() => {
    if (!term) return undefined;
    return trackPasteMode(port, () => term.modes.bracketedPasteMode);
  }, [term, port]);

  // Once a prompt dialog is answered and the session opens, `connected` flips true; the dialog had
  // already returned the focus to the sidebar, so the terminal takes it again (T30b). But if the
  // user deliberately put the focus in a field outside the terminal during the connection, keep it.
  useEffect(() => {
    if (term && active && connected) {
      const terminal = containerRef.current?.closest("[data-terminal]") ?? containerRef.current;
      if (!isExternalFieldFocus(document.activeElement, terminal)) {
        term.focus();
      }
    }
  }, [term, active, connected]);

  const theme = terminal ? resolveTerminalTheme(terminal.theme, resolvedTheme === "dark") : null;

  return (
    // `isolate`: xterm's own layers carry z-indexes (the WebGL link layer, the helpers); without a stacking
    // context of its own they painted over the session cards and took their clicks (lot 5 review, real app only).
    <div
      data-terminal
      className="relative isolate h-full w-full"
      style={{ background: theme?.background, padding: "8px 12px" }}
    >
      <TerminalMenu
        sessionId={sessionId}
        onCopy={copySelection}
        hasSelection={hasSelection}
        onPaste={() => paste()}
        onFocusTerminal={focusTerminal}
      >
        <div ref={containerRef} className="h-full w-full" />
      </TerminalMenu>
      {search && (
        <TerminalSearch
          search={search}
          open={searchOpen}
          onClose={() => setSearchOpen(false)}
          onFocusTerminal={() => term?.textarea?.focus()}
        />
      )}
    </div>
  );
}
