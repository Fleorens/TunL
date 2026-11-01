// T64: a terminal tab splits into panes, each its own session with its own run and port; the tab row, the saved
// tabs and the other tabs do not change; closing the tab closes every pane.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { ipc } from "@/lib/ipc";
import { paneIds } from "./pane-model";
import { savedTabsOf } from "./restore-tabs";
import { findRun, tabOfRun } from "./runs";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { tabIds } from "./tabs";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const saved = { type: "saved", connectionId: "a1000000-0000-4000-8000-000000000106" } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();

beforeEach(() => {
  handlers.clear();
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
  vi.spyOn(ipc, "sftpOpen").mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({ sessions: [], activeId: null, closing: null, layouts: {} });
});

function split(tabId: string, direction: "right" | "down"): string {
  const id = useSessions.getState().splitPane(tabId, direction);
  if (!id) throw new Error("the split was refused");
  return id;
}

describe("panes", () => {
  test("a split opens a new session in the same tab, focused", () => {
    const tab = useSessions.getState().open(saved, "nas");
    const right = split(tab, "right");
    const down = split(tab, "down");

    const { sessions, layouts } = useSessions.getState();
    expect(tabIds(sessions, false)).toEqual([tab]);
    expect(savedTabsOf(sessions)).toHaveLength(1);
    const layout = layouts[tab];
    expect(paneIds(layout.tree)).toEqual([tab, right, down]);
    expect(layout.activePane).toBe(down);
    expect(layout.panes.map((pane) => pane.id)).toEqual([right, down]);
    expect(layout.panes.every((pane) => pane.title === "nas" && pane.kind === "ssh")).toBe(true);
    expect(layout.panes.map((pane) => pane.target)).toEqual([saved, saved]);
    expect([...handlers.keys()]).toEqual([tab, right, down]);
    expect(getSessionPort(right)).not.toBeNull();
    expect(tabOfRun(sessions, layouts, down)).toBe(tab);
    expect(tabOfRun(sessions, layouts, tab)).toBe(tab);
  });

  test("an event of a pane's run changes that pane only", () => {
    const tab = useSessions.getState().open(quick, "quick");
    const pane = split(tab, "right");
    handlers.get(pane)?.({ type: "connected" });

    const { sessions, layouts } = useSessions.getState();
    expect(findRun(sessions, layouts, pane)?.status).toBe("connected");
    expect(findRun(sessions, layouts, tab)?.status).toBe("connecting");
  });

  test("only a terminal tab splits, and into MAX_PANES at most", () => {
    const sftp = useSessions.getState().open(quick, "files", "sftp");
    expect(useSessions.getState().splitPane(sftp, "right")).toBeNull();

    const tab = useSessions.getState().open(quick, "quick");
    split(tab, "right");
    split(tab, "down");
    split(tab, "right");
    expect(useSessions.getState().splitPane(tab, "down")).toBeNull();
    expect(paneIds(useSessions.getState().layouts[tab].tree)).toHaveLength(4);
  });

  test("the focus walks the panes of the active tab", () => {
    const tab = useSessions.getState().open(quick, "quick");
    const a = split(tab, "right");
    const b = split(tab, "down");
    const { focusNextPane, focusPane } = useSessions.getState();

    focusNextPane(1);
    expect(useSessions.getState().layouts[tab].activePane).toBe(tab);
    focusNextPane(-1);
    expect(useSessions.getState().layouts[tab].activePane).toBe(b);
    const other = useSessions.getState().open(quick, "other");
    expect(useSessions.getState().activeId).toBe(other);
    focusPane(tab, a);
    expect(useSessions.getState().activeId).toBe(tab);
    expect(useSessions.getState().layouts[tab].activePane).toBe(a);
  });

  test("closing the tab closes every pane's session and forgets its layout", () => {
    const close = vi.spyOn(ipc, "sessionClose").mockResolvedValue(undefined);
    const tab = useSessions.getState().open(quick, "quick");
    const pane = split(tab, "right");

    useSessions.getState().close(tab);
    expect(close).toHaveBeenCalledWith(tab);
    expect(close).toHaveBeenCalledWith(pane);
    expect(useSessions.getState().layouts[tab]).toBeUndefined();
    expect(getSessionPort(pane)).toBeNull();
    expect(useSessions.getState().sessions).toEqual([]);
  });
});
