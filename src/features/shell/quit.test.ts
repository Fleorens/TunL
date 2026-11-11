// T69b: what closing the window would end, and the confirmation that guards it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { TabLayout } from "@/features/sessions/pane-model";
import { newSession, type Session } from "@/features/sessions/session-model";
import { useSessions } from "@/features/sessions/store";
import { useSettings } from "@/features/settings/store";
import { newTransfer, type Transfer } from "@/features/sftp/transfer-model";
import { useTransfers } from "@/features/sftp/transfers-store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import capabilities from "../../../src-tauri/capabilities/default.json";
import { quitBlockers } from "./quit-model";
import { useQuit } from "./quit-store";

function session(id: string, status: Session["status"]): Session {
  return { ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }), status };
}

function transfer(id: string, status: Transfer["status"]): Transfer {
  return { ...newTransfer(id, "tab-1", "download", id), status };
}

function splitWith(pane: Session): Record<string, TabLayout> {
  return {
    "tab-1": {
      tree: {
        type: "split",
        direction: "right",
        first: { type: "pane", id: "tab-1" },
        second: { type: "pane", id: pane.id },
      },
      activePane: pane.id,
      panes: [pane],
    },
  };
}

function confirmSetting(on: boolean): void {
  useSettings.setState({
    settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: on } },
  });
}

describe("quitBlockers", () => {
  test("counts the tabs and panes still live, and the transfers not finished", () => {
    const sessions = [
      session("tab-1", "connected"),
      session("tab-3", "closed"),
      session("tab-4", "error"),
    ];
    const transfers = {
      a: transfer("a", "running"),
      b: transfer("b", "queued"),
      c: transfer("c", "done"),
      d: transfer("d", "failed"),
      e: transfer("e", "cancelled"),
    };
    expect(quitBlockers(sessions, splitWith(session("pane-2", "connecting")), transfers)).toEqual({
      sessions: 2,
      transfers: 2,
    });
  });

  test("nothing live: both counts are zero", () => {
    expect(quitBlockers([session("tab-1", "closed")], {}, { c: transfer("c", "done") })).toEqual({
      sessions: 0,
      transfers: 0,
    });
  });
});

describe("useQuit", () => {
  beforeEach(() => {
    confirmSetting(true);
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
    vi.spyOn(ipc, "windowDestroy").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
  });

  test("nothing live: the window may close", () => {
    expect(useQuit.getState().request()).toBe(true);
    expect(useQuit.getState().pending).toBeNull();
  });

  test("a connected session keeps the window open and says what would end", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 1, transfers: 0 });
  });

  test("a transfer in progress is enough to ask", () => {
    useTransfers.setState({ transfers: { a: transfer("a", "running") } });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 0, transfers: 1 });
  });

  test("with the confirmation off in Settings, the window closes without asking", () => {
    confirmSetting(false);
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(true);
    expect(useQuit.getState().pending).toBeNull();
  });

  test("a second request while the confirmation is shown still keeps the window", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 1, transfers: 0 });
  });

  test("confirm destroys the window, cancel does not", async () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    useQuit.getState().request();
    useQuit.getState().cancel();
    expect(useQuit.getState().pending).toBeNull();
    expect(ipc.windowDestroy).not.toHaveBeenCalled();

    useQuit.getState().request();
    await useQuit.getState().confirm();
    expect(useQuit.getState().pending).toBeNull();
    expect(ipc.windowDestroy).toHaveBeenCalledTimes(1);
  });
});

test("the window may be destroyed from the page: without it, a close handler locks the window", () => {
  expect(capabilities.permissions).toContain("core:window:allow-destroy");
});
