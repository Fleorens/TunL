// T64: a pane's port reaches its own run, like a tab's: keys, size and acks go to the pane's session.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { ipc } from "@/lib/ipc";
import { findRun } from "./runs";
import { getSessionPort, sendSessionSize } from "./session-ports";
import { useSessions } from "./store";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();

beforeEach(() => {
  handlers.clear();
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({ sessions: [], activeId: null, closing: null, layouts: {} });
});

/** A tab split once, its pane connected, and the pane's port. */
function connectedPane() {
  const tab = useSessions.getState().open(quick, "quick");
  const pane = useSessions.getState().splitPane(tab, "right");
  if (!pane) throw new Error("the split was refused");
  handlers.get(pane)?.({ type: "connected" });
  const port = getSessionPort(pane)?.port;
  if (!port) throw new Error("no port");
  return { pane, port };
}

describe("pane ports", () => {
  test("keys typed in a pane go to the pane's run", () => {
    const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
    const { pane, port } = connectedPane();
    port.write("x");
    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0][0]).toBe(pane);
  });

  test("a pane's size is kept in the pane and sent to its run", () => {
    const resize = vi.spyOn(ipc, "sshResize").mockResolvedValue(undefined);
    const { pane, port } = connectedPane();
    port.resize(120, 40);
    const { sessions, layouts } = useSessions.getState();
    expect(findRun(sessions, layouts, pane)?.size).toEqual({ cols: 120, rows: 40 });
    expect(resize).toHaveBeenCalledWith(pane, { cols: 120, rows: 40 });

    resize.mockClear();
    sendSessionSize(pane);
    expect(resize).toHaveBeenCalledExactlyOnceWith(pane, { cols: 120, rows: 40 });
  });
});
