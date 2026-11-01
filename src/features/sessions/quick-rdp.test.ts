// T63: an RDP address opens a quick RDP tab, through `rdp_open_quick`, again on Relaunch, and is never saved.
import { afterEach, describe, expect, test, vi } from "vitest";
import { parseQuickConnect } from "@/features/palette/quick-connect";
import { ipc } from "@/lib/ipc";
import { openQuickSession } from "./open-session";
import { savedTabsOf } from "./restore-tabs";
import { useSessions } from "./store";

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({ sessions: [], activeId: null, closing: null });
});

describe("quick RDP", () => {
  test("an RDP address opens an RDP tab on a quick target", () => {
    const quick = vi.spyOn(ipc, "rdpOpenQuick").mockResolvedValue(undefined);
    const saved = vi.spyOn(ipc, "rdpOpen").mockResolvedValue(undefined);
    const target = parseQuickConnect("rdp://admin@10.0.0.9");
    if (!target) throw new Error("the address should parse");
    openQuickSession(target);

    const [session] = useSessions.getState().sessions;
    expect(session.kind).toBe("rdp");
    expect(session.title).toBe("admin@10.0.0.9");
    expect(session.target).toEqual({
      type: "quick",
      host: "10.0.0.9",
      port: 3389,
      username: "admin",
    });
    expect(quick).toHaveBeenCalledWith(
      session.runId,
      "10.0.0.9",
      3389,
      "admin",
      expect.any(Function),
    );
    expect(saved).not.toHaveBeenCalled();
    expect(savedTabsOf(useSessions.getState().sessions)).toEqual([]);
  });

  test("Relaunch calls the quick command again, with a new run", () => {
    const quick = vi.spyOn(ipc, "rdpOpenQuick").mockResolvedValue(undefined);
    const target = parseQuickConnect("rdp://win-02:3390");
    if (!target) throw new Error("the address should parse");
    openQuickSession(target);
    const [first] = useSessions.getState().sessions;
    expect(first.title).toBe("win-02:3390");

    useSessions.getState().reconnect(first.id);
    const [again] = useSessions.getState().sessions;
    expect(again.runId).not.toBe(first.runId);
    expect(quick).toHaveBeenLastCalledWith(again.runId, "win-02", 3390, null, expect.any(Function));
  });
});
