// Start one attempt of a tab, or of one of its panes (T64). Moved from `store.ts` and adapted: the session of a
// `runId` is found with `findRun` / `mapRun`, so a pane's session updates the same way a tab's does.
// This module and `store.ts` import each other: `useSessions` is only read inside functions, never at load time.
import type { SessionEvent } from "@/bindings/SessionEvent";
import { useConnections } from "@/features/connections/store";
import { usePrompts } from "@/features/prompts/store";
import { toAppError } from "@/lib/errors";
import { ipc, type TerminalSize } from "@/lib/ipc";
import { findRun, mapRun } from "./runs";
import { applySessionEvent, type Session } from "./session-model";
import { getSessionPort, sendSessionSize } from "./session-ports";
import { cdCommand } from "./shell-quote";
import { useSessions } from "./store";

const DEFAULT_SIZE: TerminalSize = { cols: 80, rows: 24 };

/**
 * Start one attempt: open the backend session, apply its events (only while they belong to this run),
 * and push its bytes to the pane's port. A refusal at the Target step becomes an error on the session.
 */
export function start(id: string, runId: string): void {
  const session = findRun(useSessions.getState().sessions, useSessions.getState().layouts, id);
  if (!session) return;

  const onEvent = (event: SessionEvent): void => {
    const current = findRun(useSessions.getState().sessions, useSessions.getState().layouts, id);
    // A late event of a previous attempt (before a reconnect) must not touch this tab or pane.
    if (!current || current.runId !== runId) return;
    const next = applySessionEvent(current, event);
    useSessions.setState((state) => {
      const { sessions, layouts } = mapRun(state, id, () => next);
      return {
        sessions,
        layouts,
        // A pending close confirmation no longer applies once the session is not connected: drop its id.
        closing: dropClosing(state.closing, id, next.status),
        // The same for a pane waiting for its own close confirmation.
        closingPane:
          state.closingPane?.paneId === id && next.status !== "connected"
            ? null
            : state.closingPane,
      };
    });
    // When the attempt ends (error or closed), drop this run's pending questions: an answer typed
    // after the backend abandoned its wait (PROMPT_TIMEOUT) would otherwise go into the void.
    if (current.status !== next.status && (next.status === "error" || next.status === "closed")) {
      usePrompts.getState().dropSession(runId);
    }
    if (event.type === "connected") {
      // An SFTP pane has no terminal to size; only SSH does.
      if (session.kind === "ssh") sendSessionSize(id);
      // A folder kept for this tab or pane goes out on every connect, so a reconnect lands in it again.
      const startDir = useSessions.getState().startDirs[id];
      if (session.kind === "ssh" && startDir) {
        getSessionPort(id)?.port.write(cdCommand(startDir));
      }
      if (current.connectionId) void useConnections.getState().touch(current.connectionId);
    }
  };

  const onOutput = (bytes: Uint8Array): void => {
    getSessionPort(id)?.push(bytes);
  };

  const onError = (error: unknown): void => {
    useSessions.setState((state) => {
      const { sessions, layouts } = mapRun(state, id, (pane) =>
        pane.runId === runId
          ? applySessionEvent(pane, { type: "error", error: toAppError(error) })
          : pane,
      );
      return { sessions, layouts };
    });
  };

  openBackend(session, runId, onEvent, onOutput).catch(onError);
}

/**
 * Choose the backend call for this pane's kind: RDP against its saved connection, SFTP against its target,
 * otherwise a shell with its terminal size and callbacks (events and bytes through the two channels).
 */
function openBackend(
  session: Session,
  runId: string,
  onEvent: (event: SessionEvent) => void,
  onOutput: (bytes: Uint8Array) => void,
): Promise<unknown> {
  if (session.kind === "rdp") {
    // A quick target (an `rdp://` address) opens through `rdp_open_quick`; a saved connection through
    // `rdp_open` (unchanged). "Relaunch" calls the right command again, through this same branch.
    if (session.target.type === "quick") {
      return ipc.rdpOpenQuick(
        runId,
        session.target.host,
        session.target.port,
        session.target.username,
        onEvent,
      );
    }
    if (!session.connectionId) {
      return Promise.reject(new Error("an RDP tab needs a saved connection"));
    }
    return ipc.rdpOpen(runId, session.connectionId, onEvent);
  }
  if (session.kind === "sftp") {
    return ipc.sftpOpen(runId, session.target, onEvent);
  }
  return ipc.sshOpen(runId, session.target, session.size ?? DEFAULT_SIZE, { onEvent, onOutput });
}

/** The close confirmation without `id` once its session is no longer connected; `null` when nothing is left. */
function dropClosing(
  closing: readonly string[] | null,
  id: string,
  status: Session["status"],
): readonly string[] | null {
  if (!closing?.includes(id) || status === "connected") return closing;
  const rest = closing.filter((closingId) => closingId !== id);
  return rest.length === 0 ? null : rest;
}
