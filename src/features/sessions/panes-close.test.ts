// T64c: a pane closes alone (the tab's own pane too), the last pane closes the tab, a connected pane asks first,
// and a pane reconnects alone.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { useSettings } from "@/features/settings/store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import { paneIds } from "./pane-model";
import { findRun } from "./runs";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { tabIds } from "./tabs";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();
let closed: string[] = [];

beforeEach(() => {
  handlers.clear();
  closed = [];
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
  vi.spyOn(ipc, "sessionClose").mockImplementation((sessionId) => {
    closed.push(sessionId);
    return Promise.resolve();
  });
  useSettings.setState({
    settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: true } },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({
    sessions: [],
    activeId: null,
    closing: null,
    closingPane: null,
    layouts: {},
  });
});

function openSplit(): { tab: string; pane: string } {
  const tab = useSessions.getState().open(quick, "quick");
  const pane = useSessions.getState().splitPane(tab, "right");
  if (!pane) throw new Error("the split was refused");
  return { tab, pane };
}

describe("closing panes", () => {
  test("a pane closes alone and the focus goes to the one left", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);

    expect(closed).toEqual([pane]);
    expect(getSessionPort(pane)).toBeNull();
    expect(useSessions.getState().layouts[tab]).toBeUndefined();
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);
  });

  test("the tab's own pane closes too, and the tab stays with the other one", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, tab);

    expect(closed).toEqual([tab]);
    expect(getSessionPort(tab)).toBeNull();
    const layout = useSessions.getState().layouts[tab];
    expect(paneIds(layout.tree)).toEqual([pane]);
    expect(layout.activePane).toBe(pane);
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);

    useSessions.getState().close(tab);
    expect(closed).toEqual([tab, pane]);
    expect(useSessions.getState().sessions).toEqual([]);
  });

  test("the last pane closes the tab", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);
    useSessions.getState().closePane(tab, tab);
    expect(useSessions.getState().sessions).toEqual([]);
    expect(closed).toEqual([pane, tab]);
  });

  test("a connected pane asks first; one that disconnects meanwhile drops the question", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, pane);
    expect(useSessions.getState().closingPane).toEqual({ tabId: tab, paneId: pane });
    expect(closed).toEqual([]);
    useSessions.getState().cancelClosePane();
    expect(useSessions.getState().closingPane).toBeNull();

    useSessions.getState().requestClosePane(tab, pane);
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    expect(useSessions.getState().closingPane).toBeNull();

    handlers.get(tab)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, tab);
    useSessions.getState().confirmClosePane();
    expect(closed).toEqual([tab]);
  });

  test("a split tab is connected when one of its panes is", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClose(tab);
    expect(useSessions.getState().closing).toEqual([tab]);
    useSessions.getState().confirmClose();
    expect(closed).toHaveLength(2);
    expect(closed).toEqual(expect.arrayContaining([tab, pane]));
  });
});

describe("reconnecting a pane", () => {
  test("a new attempt of that pane only, focused", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    useSessions.getState().focusPane(tab, tab);

    useSessions.getState().reconnect(pane);
    const { sessions, layouts } = useSessions.getState();
    const again = findRun(sessions, layouts, pane);
    expect(again?.status).toBe("connecting");
    expect(again?.runId).not.toBe(pane);
    expect(findRun(sessions, layouts, tab)?.runId).toBe(tab);
    expect(layouts[tab].activePane).toBe(pane);
    expect([...handlers.keys()]).toEqual([tab, pane, again?.runId]);
  });
});
