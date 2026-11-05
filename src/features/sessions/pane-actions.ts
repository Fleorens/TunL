// Close or reconnect one pane of a split tab (T64c), called by the store so `store.ts` stays short.
// This module and `store.ts` import each other: `useSessions` is only read inside functions, never at load time.
import { usePrompts } from "@/features/prompts/store";
import { notifyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { type PaneNode, paneIds, removePane, type TabLayout } from "./pane-model";
import { findRun, mapRun, tabOfRun } from "./runs";
import { restartSession, type Session } from "./session-model";
import { removeSessionPort } from "./session-ports";
import { start } from "./session-run";
import { useSessions } from "./store";

/** The pane ids of a tab: its tree for a split tab, else the tab itself. */
export function tabPaneIds(layouts: Readonly<Record<string, TabLayout>>, tabId: string): string[] {
  const layout = layouts[tabId];
  return layout ? paneIds(layout.tree) : [tabId];
}

/** A tab counts as connected when one of the panes of its tree is. */
export function isTabConnected(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  tabId: string,
): boolean {
  return tabPaneIds(layouts, tabId).some(
    (id) => findRun(sessions, layouts, id)?.status === "connected",
  );
}

/** Close a backend run: its pending questions dropped, then the session closed. */
export function closeRun(runId: string): void {
  // Dropping a session's prompt removes its dialogue from the queue (the backend cancels its wait).
  usePrompts.getState().dropSession(runId);
  ipc.sessionClose(runId).catch(notifyError);
}

/** The node that takes the place of `id` once it is removed (its sibling), or null when none. */
function siblingOf(node: PaneNode, id: string): PaneNode | null {
  if (node.type === "pane") return null;
  if (node.first.type === "pane" && node.first.id === id) return node.second;
  if (node.second.type === "pane" && node.second.id === id) return node.first;
  return siblingOf(node.first, id) ?? siblingOf(node.second, id);
}

/** The layout of `tabId` once `paneId` is closed; `undefined` when the tree is back to the tab alone. */
function layoutWithout(layout: TabLayout, tabId: string, paneId: string): TabLayout | undefined {
  const tree = removePane(layout.tree, paneId) ?? layout.tree;
  const ids = paneIds(tree);
  if (ids.length === 1 && ids[0] === tabId) return undefined;
  const sibling = siblingOf(layout.tree, paneId);
  const activePane = (sibling && paneIds(sibling)[0]) ?? ids[0];
  return { tree, activePane, panes: layout.panes.filter((pane) => pane.id !== paneId) };
}

/** Close one pane now; the last pane of a tab closes the whole tab. */
export function closePane(tabId: string, paneId: string): void {
  const { sessions, layouts } = useSessions.getState();
  const ids = tabPaneIds(layouts, tabId);
  if (!ids.includes(paneId)) return;
  const layout = layouts[tabId];
  if (ids.length === 1 || !layout) {
    useSessions.getState().close(tabId);
    return;
  }
  const session = findRun(sessions, layouts, paneId);
  if (session) closeRun(session.runId);
  removeSessionPort(paneId);
  const next = layoutWithout(layout, tabId, paneId);
  useSessions.setState((state) => {
    const rest = Object.fromEntries(Object.entries(state.layouts).filter(([key]) => key !== tabId));
    const startDirs = Object.fromEntries(
      Object.entries(state.startDirs).filter(([key]) => key === tabId || key !== paneId),
    );
    const closingPane = state.closingPane?.paneId === paneId ? null : state.closingPane;
    return { layouts: next ? { ...rest, [tabId]: next } : rest, startDirs, closingPane };
  });
}

/** Close one pane, after a confirmation when it is connected and confirmation is on. */
export function requestClosePane(tabId: string, paneId: string, confirm: boolean): void {
  const { sessions, layouts } = useSessions.getState();
  if (!tabPaneIds(layouts, tabId).includes(paneId)) return;
  const connected = findRun(sessions, layouts, paneId)?.status === "connected";
  if (connected && confirm) {
    useSessions.setState({ closingPane: { tabId, paneId } });
  } else {
    closePane(tabId, paneId);
  }
}

/** A new attempt on a tab or one pane, with a fresh backend run; its tab active and the pane focused. */
export function reconnect(id: string): void {
  const { sessions, layouts } = useSessions.getState();
  const tabId = tabOfRun(sessions, layouts, id);
  if (!tabId) return;
  const runId = crypto.randomUUID();
  useSessions.setState((state) => {
    const mapped = mapRun(state, id, (session) => restartSession(session, runId));
    const layout = mapped.layouts[tabId];
    const focused =
      layout && paneIds(layout.tree).includes(id)
        ? { ...mapped.layouts, [tabId]: { ...layout, activePane: id } }
        : mapped.layouts;
    return { sessions: mapped.sessions, layouts: focused, activeId: tabId };
  });
  start(id, runId);
}
