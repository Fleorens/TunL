// T61b: the right-click menu of a connected SSH terminal: Copy, Paste, then a "Saved commands" submenu. Copy and
// Paste do exactly what Ctrl+Shift+C and Ctrl+Shift+V do. The terminal is the `asChild` trigger, so the menu only
// adds the right-click; a choice returns the focus to it.
import { Copy, ClipboardPaste as PasteIcon, Save } from "lucide-react";
import type { ReactElement } from "react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useConnections } from "@/features/connections/store";
import { findRun } from "@/features/sessions/runs";
import { useSessions } from "@/features/sessions/store";
import { sendSnippet } from "@/features/snippets/send-snippet";
import { snippetsFor } from "@/features/snippets/snippet-model";
import { useSnippets } from "@/features/snippets/store";

interface TerminalMenuProps {
  /** This terminal's tab, for the offered commands and the send target. `undefined` for a terminal
     without a session (the dev gallery): no command is offered. */
  sessionId?: string;
  /** Copy the current selection to the clipboard, exactly like Ctrl+Shift+C. */
  onCopy: () => void;
  /** Whether the terminal currently has a selection: Copy is disabled without one. */
  hasSelection: () => boolean;
  /** Paste the clipboard into the terminal, exactly like Ctrl+Shift+V. */
  onPaste: () => void;
  /** Return the focus to the terminal after a choice. */
  onFocusTerminal: () => void;
  children: ReactElement;
}

/** The terminal right-click menu: Copy, Paste, then a "Saved commands" submenu. */
export function TerminalMenu({
  sessionId,
  onCopy,
  hasSelection,
  onPaste,
  onFocusTerminal,
  children,
}: TerminalMenuProps) {
  const { t } = useTranslation();

  // The session behind this terminal: its connection (for the offered commands) and its status (the submenu is
  // disabled until it is connected). `sessionId` is the pane's id (PaneBody passes it), so `findRun` finds a
  // pane other than the tab's own. The snippets are read raw, then the offered ones are derived (no filter in
  // the selector, so it does not rebuild every render).
  const session = useSessions((s) => findRun(s.sessions, s.layouts, sessionId ?? ""));
  const connections = useConnections((s) => s.connections);
  const connectionId = session?.connectionId ?? null;
  const connection = useMemo(
    () => (connectionId ? (connections.find((c) => c.id === connectionId) ?? null) : null),
    [connectionId, connections],
  );
  const allSnippets = useSnippets((s) => s.snippets);
  const snippets = useMemo(() => snippetsFor(allSnippets, connection), [allSnippets, connection]);
  const connected = session?.status === "connected";
  // The selection is read when the menu opens: nothing re-renders this component when it changes.
  const [canCopy, setCanCopy] = useState(false);

  return (
    <ContextMenu onOpenChange={(open) => open && setCanCopy(hasSelection())}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          onClick={() => {
            onCopy();
            onFocusTerminal();
          }}
          disabled={!canCopy}
        >
          <Copy className="size-3.5" />
          {t("terminal.menu.copy")}
        </ContextMenuItem>
        <ContextMenuItem
          onClick={() => {
            onPaste();
            onFocusTerminal();
          }}
        >
          <PasteIcon className="size-3.5" />
          {t("terminal.menu.paste")}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuSub>
          <ContextMenuSubTrigger disabled={!connected}>
            <Save className="size-3.5" />
            {t("terminal.menu.snippets")}
          </ContextMenuSubTrigger>
          <ContextMenuSubContent>
            {snippets.length === 0 ? (
              <ContextMenuItem disabled>{t("terminal.menu.noSnippets")}</ContextMenuItem>
            ) : (
              snippets.map((snippet) => (
                <ContextMenuItem
                  key={snippet.id}
                  onClick={() => {
                    if (sessionId) sendSnippet(sessionId, snippet);
                    onFocusTerminal();
                  }}
                >
                  {snippet.name}
                </ContextMenuItem>
              ))
            )}
          </ContextMenuSubContent>
        </ContextMenuSub>
      </ContextMenuContent>
    </ContextMenu>
  );
}
