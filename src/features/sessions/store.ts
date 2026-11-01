// The session tabs: open, switch, close (with confirmation), and reconnect (docs/01 §6.2).
// The live xterm ports live in `session-ports.ts`, never here, so this state stays immutable and clone-able.
import { create } from "zustand";
import type { SessionTarget } from "@/bindings/SessionTarget";
import { usePrompts } from "@/features/prompts/store";
import { useSettings } from "@/features/settings/store";
import { notifyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { besideTitle } from "./beside-title";
import {
  MAX_PANES,
  nextPane,
  type PaneNode,
  paneIds,
  type SplitDirection,
  splitPane,
  type TabLayout,
} from "./pane-model";
import {
  newSession,
  restartSession,
  type Session,
  type SessionKind,
  uniqueTitle,
} from "./session-model";
import { registerSessionPort, removeSessionPort } from "./session-ports";
import { start } from "./session-run";
import { hasControlChar } from "./shell-quote";
import { moveTab, neighbourTab, relativeTab, SETTINGS_TAB, tabIds, tabsRightOf } from "./tabs";

interface SessionsState {
  sessions: readonly Session[];
  activeId: string | null;
  /** The session tab ids waiting for the close confirmation, or null. */
  closing: readonly string[] | null;
  /** The split tabs, by tab id. A tab absent here has one pane: itself. */
  layouts: Record<string, TabLayout>;
  /** The Settings tab is open (a virtual tab, never a session id). */
  settingsOpen: boolean;
  /** The folder a freshly opened SSH tab should `cd` into, keyed by tab id, removed on close. */
  startDirs: Record<string, string>;
  /** Open a tab on a target, make it active, and start the attempt. Returns the tab id. */
  open: (
    target: SessionTarget,
    name: string,
    kind?: SessionKind,
    options?: { dir?: string },
  ) => string;
  activate: (id: string) => void;
  /** Alt+1…8, Alt+9 = last. */
  activateIndex: (index: number) => void;
  activateRelative: (delta: 1 | -1) => void;
  /** Open the Settings tab and make it active (a second open goes to the same tab). */
  openSettings: () => void;
  /** Close the Settings tab; focus the tab that was next to it. */
  closeSettings: () => void;
  /** Reorder the sessions following `ids`: an unknown id is dropped, an absent one stays last. */
  reorder: (ids: readonly string[]) => void;
  /** Move the active tab one step in the row, without wrapping (nothing at an edge). */
  moveActive: (delta: 1 | -1) => void;
  /** Open a new tab on the same target and kind as `id`, active (an SSH `cd` folder is kept). */
  duplicate: (id: string) => void;
  /** Close the non-connected tabs now; the connected ones, if any and confirmation is on, wait here. */
  requestCloseMany: (ids: readonly string[]) => void;
  /** Close a single tab (the Settings tab closes without confirmation). */
  requestClose: (id: string) => void;
  /** Close every tab in `closing`. */
  confirmClose: () => void;
  /** Keep every tab in `closing`. */
  cancelClose: () => void;
  /** Close every tab but `id` (the Settings tab is never closed). */
  closeOthers: (id: string) => void;
  /** Close every tab to the right of `id` (the Settings tab is never closed). */
  closeRight: (id: string) => void;
  close: (id: string) => void;
  /** Split the focused pane of a terminal (`ssh`) tab: a new pane on the same target, focused, its own session
   *  started at once. Returns its id, or null (not an SSH tab, or already `MAX_PANES` panes). */
  splitPane: (tabId: string, direction: SplitDirection) => string | null;
  /** Focus a pane of a tab (and make that tab active). An unknown pane: nothing. */
  focusPane: (tabId: string, paneId: string) => void;
  /** Move the focus to the next or previous pane of the active tab, wrapping. One pane: nothing. */
  focusNextPane: (delta: 1 | -1) => void;
  /** A new attempt on the same tab, with a fresh backend run. */
  reconnect: (id: string) => void;
}

export const useSessions = create<SessionsState>()((set, get) => ({
  sessions: [],
  activeId: null,
  closing: null,
  layouts: {},
  settingsOpen: false,
  startDirs: {},

  open(target, name, kind = "ssh", options) {
    const id = crypto.randomUUID();
    const title = uniqueTitle(
      name,
      get().sessions.map((session) => session.title),
    );
    // A folder to land in lives on the store, not on the `Session` (its shape is fixed by its test). One with a
    // control character is dropped: the terminal's line editor would act on it before the shell reads the quotes.
    const dir = options?.dir;
    const startDir = kind === "ssh" && dir && !hasControlChar(dir) ? dir : undefined;
    // An SFTP tab has no terminal port; only SSH registers one.
    if (kind === "ssh") registerSessionPort(id);
    set((state) => ({
      sessions: [...state.sessions, newSession(id, title, target, kind)],
      activeId: id,
      ...(startDir ? { startDirs: { ...state.startDirs, [id]: startDir } } : {}),
    }));
    start(id, id);
    return id;
  },

  activate(id) {
    set({ activeId: id });
  },

  activateIndex(index) {
    set((state) => {
      const ids = tabIds(state.sessions, state.settingsOpen);
      if (ids.length === 0) return {};
      const target = ids[Math.min(index, ids.length - 1)];
      return target ? { activeId: target } : {};
    });
  },

  activateRelative(delta) {
    set((state) => {
      const next = relativeTab(tabIds(state.sessions, state.settingsOpen), state.activeId, delta);
      return next ? { activeId: next } : {};
    });
  },

  openSettings() {
    set({ settingsOpen: true, activeId: SETTINGS_TAB });
  },

  closeSettings() {
    set((state) => ({
      settingsOpen: false,
      activeId:
        state.activeId === SETTINGS_TAB
          ? (neighbourTab(tabIds(state.sessions, state.settingsOpen), SETTINGS_TAB) ?? null)
          : state.activeId,
    }));
  },

  /** Reorder the sessions following `ids`: an unknown id is dropped, an absent one keeps its place last. */
  reorder(ids) {
    set((state) => {
      const byId = new Map(state.sessions.map((session) => [session.id, session]));
      const ordered = ids
        .map((id) => byId.get(id))
        .filter((session): session is Session => session !== undefined);
      const absent = state.sessions.filter((session) => !ids.includes(session.id));
      return { sessions: [...ordered, ...absent] };
    });
  },

  /** Move the active tab one step in the row, without wrapping; the Settings tab stays last. */
  moveActive(delta) {
    set((state) => {
      const activeId = state.activeId;
      if (activeId === null) return {};
      const ids = tabIds(state.sessions, state.settingsOpen);
      const index = ids.indexOf(activeId);
      if (index === -1) return {};
      const target = index + delta;
      if (target < 0 || target >= ids.length) return {};
      const byId = new Map(state.sessions.map((session) => [session.id, session]));
      const sessions = moveTab(ids, activeId, target)
        .filter((id) => id !== SETTINGS_TAB)
        .map((id) => byId.get(id))
        .filter((session): session is Session => session !== undefined);
      return { sessions };
    });
  },

  /** Open a new tab on the same target and kind as `id`, active; an SSH `cd` folder is kept. */
  duplicate(id) {
    const session = get().sessions.find((s) => s.id === id);
    if (!session) return;
    const startDir = get().startDirs[id];
    get().open(
      session.target,
      besideTitle(session),
      session.kind,
      startDir ? { dir: startDir } : undefined,
    );
  },

  /**
   * Close the non-connected tabs now; the connected ones, if there is at least one and confirmation is on,
   * wait in `closing` for a single confirmation (otherwise they close now too, no dialog).
   */
  requestCloseMany(ids) {
    const confirm = useSettings.getState().settings?.ui.confirmCloseActiveSession === true;
    const connected: string[] = [];
    for (const id of ids) {
      if (id === SETTINGS_TAB) {
        get().closeSettings();
        continue;
      }
      const session = get().sessions.find((s) => s.id === id);
      if (!session) continue;
      if (session.status === "connected") {
        connected.push(id);
      } else {
        get().close(id);
      }
    }
    if (connected.length === 0) return;
    if (confirm) {
      set({ closing: connected });
    } else {
      for (const id of connected) get().close(id);
    }
  },

  requestClose(id) {
    get().requestCloseMany([id]);
  },

  confirmClose() {
    const ids = get().closing;
    set({ closing: null });
    for (const id of ids ?? []) get().close(id);
  },

  cancelClose() {
    set({ closing: null });
  },

  closeOthers(id) {
    get().requestCloseMany(
      get()
        .sessions.filter((s) => s.id !== id)
        .map((s) => s.id),
    );
  },

  closeRight(id) {
    const ids = tabIds(get().sessions, get().settingsOpen);
    get().requestCloseMany(tabsRightOf(ids, id).filter((tabId) => tabId !== SETTINGS_TAB));
  },

  close(id) {
    const session = get().sessions.find((s) => s.id === id);
    const layout = get().layouts[id];
    // A split tab closes every pane too: its own session, then each pane's, with its own run and port.
    const panes = layout?.panes ?? [];
    const runs = [session?.runId, ...panes.map((pane) => pane.runId)].filter(
      (runId): runId is string => runId !== undefined,
    );
    const panesToClose = [id, ...panes.map((pane) => pane.id)];
    for (const runId of runs) {
      // Dropping a session's prompt removes its dialogue from the queue (the backend cancels its wait).
      usePrompts.getState().dropSession(runId);
      ipc.sessionClose(runId).catch(notifyError);
    }
    for (const paneId of panesToClose) removeSessionPort(paneId);
    set((state) => {
      const remaining = state.sessions.filter((s) => s.id !== id);
      const startDirs = Object.fromEntries(
        Object.entries(state.startDirs).filter(([key]) => key !== id),
      );
      const layouts = Object.fromEntries(
        Object.entries(state.layouts).filter(([key]) => key !== id),
      );
      if (state.activeId !== id) return { sessions: remaining, startDirs, layouts };
      return {
        sessions: remaining,
        startDirs,
        layouts,
        activeId: neighbourTab(tabIds(state.sessions, state.settingsOpen), id) ?? null,
      };
    });
  },

  splitPane(tabId, direction) {
    const session = get().sessions.find((s) => s.id === tabId);
    // Only a terminal (`ssh`) tab splits; an SFTP or RDP tab keeps its single pane.
    if (session?.kind !== "ssh") return null;
    const layout = get().layouts[tabId];
    // The tab itself counts as the first pane, before any split.
    const count = layout ? paneIds(layout.tree).length : 1;
    if (count >= MAX_PANES) return null;

    const paneId = crypto.randomUUID();
    // A pane is a session like another, on the same target, of the same kind.
    const pane = newSession(paneId, session.title, session.target, "ssh");
    registerSessionPort(paneId);

    // Split the focused pane: the tab itself before the first split, else the last focused pane.
    const focusId = layout ? layout.activePane : tabId;
    const root: PaneNode = layout ? layout.tree : { type: "pane", id: tabId };
    const tree = splitPane(root, focusId, direction, paneId);
    const newLayout: TabLayout = {
      tree,
      activePane: paneId,
      panes: [...(layout?.panes ?? []), pane],
    };

    set((state) => ({
      layouts: { ...state.layouts, [tabId]: newLayout },
      // The new pane is focused, so its tab stays active.
      activeId: tabId,
    }));
    // The pane starts its own attempt at once, on its own run and port.
    start(paneId, paneId);
    return paneId;
  },

  focusPane(tabId, paneId) {
    const layout = get().layouts[tabId];
    if (layout) {
      // An unknown pane: nothing.
      if (!paneIds(layout.tree).includes(paneId)) return;
      set((state) => ({
        activeId: tabId,
        layouts: {
          ...state.layouts,
          [tabId]: { ...layout, activePane: paneId },
        },
      }));
    } else if (paneId === tabId) {
      // A single-pane tab has one pane: itself.
      set({ activeId: tabId });
    }
  },

  focusNextPane(delta) {
    const activeId = get().activeId;
    if (activeId === null) return;
    const layout = get().layouts[activeId];
    // One pane: nothing.
    if (!layout) return;
    const next = nextPane(layout.tree, layout.activePane, delta);
    set((state) => ({
      layouts: {
        ...state.layouts,
        [activeId]: { ...layout, activePane: next },
      },
    }));
  },

  reconnect(id) {
    const session = get().sessions.find((s) => s.id === id);
    if (!session) return;
    const runId = crypto.randomUUID();
    set((state) => ({
      sessions: state.sessions.map((s) => (s.id === id ? restartSession(s, runId) : s)),
      activeId: id,
    }));
    start(id, runId);
  },
}));
