// T66: a saved command reaches the pane it was sent to, whether that pane is the tab itself or not.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Snippet } from "@/bindings/Snippet";
import { newSession, type Session } from "@/features/sessions/session-model";
import { registerSessionPort, removeSessionPort } from "@/features/sessions/session-ports";
import { useSessions } from "@/features/sessions/store";
import { ipc } from "@/lib/ipc";
import { sendSnippet } from "./send-snippet";

const disk: Snippet = { id: "s-1", name: "Disk usage", text: "df -h", scope: [] };

function session(id: string, status: Session["status"]): Session {
  return { ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }), status };
}

function splitTab(paneStatus: Session["status"]): void {
  useSessions.setState({
    sessions: [session("tab-1", "connected")],
    activeId: "tab-1",
    layouts: {
      "tab-1": {
        tree: {
          type: "split",
          direction: "right",
          first: { type: "pane", id: "tab-1" },
          second: { type: "pane", id: "pane-2" },
        },
        activePane: "pane-2",
        panes: [session("pane-2", paneStatus)],
      },
    },
  });
}

beforeEach(() => {
  registerSessionPort("tab-1");
  registerSessionPort("pane-2");
});

afterEach(() => {
  removeSessionPort("tab-1");
  removeSessionPort("pane-2");
  useSessions.setState({ sessions: [], activeId: null, layouts: {} });
  vi.restoreAllMocks();
});

test("a pane other than the tab's own receives the command", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("connected");
  sendSnippet("pane-2", disk);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith("pane-2", "df -h");
});

test("the tab's own pane still receives it", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("connected");
  sendSnippet("tab-1", disk);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith("tab-1", "df -h");
});

test("a pane that is not connected receives nothing", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("closed");
  sendSnippet("pane-2", disk);
  expect(write).not.toHaveBeenCalled();
});
