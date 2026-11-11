// The session of a tab, or of one of its panes, by its id (T64). Pure, so the store can find and update a
// pane's session the same way it does a tab's, without knowing whether the id is a tab or a pane.

import type { TabLayout } from "./pane-model";
import type { Session } from "./session-model";

/**
 * The session that has the keyboard: the focused pane of the active tab when it is split
 * (`layouts[activeId].activePane`), else the tab itself. `null` when there is no active tab, when it is the
 * Settings tab, or when the id is unknown.
 */
export function focusedRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  activeId: string | null,
): Session | null {
  if (activeId === null) return null;
  const tab = sessions.find((session) => session.id === activeId);
  if (!tab) return null;
  const layout = layouts[activeId];
  if (!layout) return tab;
  if (layout.activePane === activeId) return tab;
  return layout.panes.find((pane) => pane.id === layout.activePane) ?? null;
}

/** The session of a tab or of a pane, by its id; null when none. */
export function findRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  id: string,
): Session | null {
  const tab = sessions.find((session) => session.id === id);
  if (tab) return tab;
  for (const layout of Object.values(layouts)) {
    const pane = layout.panes.find((pane) => pane.id === id);
    if (pane) return pane;
  }
  return null;
}

/** The tab a session belongs to: its own id for a tab, its tab's id for a pane, null when none. */
export function tabOfRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  id: string,
): string | null {
  const tab = sessions.find((session) => session.id === id);
  if (tab) return tab.id;
  for (const [tabId, layout] of Object.entries(layouts)) {
    const pane = layout.panes.find((pane) => pane.id === id);
    if (pane) return tabId;
  }
  return null;
}

/**
 * `sessions` and `layouts` with the session `id` (tab or pane) replaced by `update(session)`: new objects for
 * what changed, the same objects for the rest. Unknown `id`: both returned as they are.
 */
export function mapRun(
  state: {
    sessions: readonly Session[];
    layouts: Readonly<Record<string, TabLayout>>;
  },
  id: string,
  update: (session: Session) => Session,
): { sessions: readonly Session[]; layouts: Record<string, TabLayout> } {
  const tab = state.sessions.find((session) => session.id === id);
  if (tab) {
    return {
      sessions: state.sessions.map((session) => (session.id === id ? update(session) : session)),
      layouts: state.layouts,
    };
  }
  const layouts: Record<string, TabLayout> = { ...state.layouts };
  for (const tabId of Object.keys(layouts)) {
    const layout = layouts[tabId];
    if (!layout.panes.some((pane) => pane.id === id)) continue;
    layouts[tabId] = {
      ...layout,
      panes: layout.panes.map((pane) => (pane.id === id ? update(pane) : pane)),
    };
    return { sessions: state.sessions, layouts };
  }
  return { sessions: state.sessions, layouts: state.layouts };
}
