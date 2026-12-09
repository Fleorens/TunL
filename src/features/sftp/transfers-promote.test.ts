// The promotion of waiting transfers (T68): a tab fills every free slot when transfers end, and a waiting
// transfer whose pending entry is gone never blocks the ones behind it.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { RemoteEntry } from "@/bindings/RemoteEntry";
import type { TransferEvent } from "@/bindings/TransferEvent";
import { ipc } from "@/lib/ipc";
import { newTransfer, type Transfer } from "./transfer-model";
import { useTransfers } from "./transfers-store";

/** The event callback of each started download, in the order the backend was asked. */
let started: Array<(event: TransferEvent) => void> = [];

function file(name: string): RemoteEntry {
  return {
    name,
    path: `/srv/${name}`,
    kind: "file",
    size: 1,
    modifiedAt: null,
    permissions: 0o644,
    hidden: false,
  };
}

function statuses(sessionId = "tab-1"): string[] {
  return Object.values(useTransfers.getState().transfers)
    .filter((transfer) => transfer.sessionId === sessionId)
    .map((transfer) => transfer.status);
}

function transferNamed(name: string): Transfer {
  const found = Object.values(useTransfers.getState().transfers).find((t) => t.name === name);
  if (!found) throw new Error(`no transfer named ${name}`);
  return found;
}

async function downloadAll(sessionId: string, names: string[]): Promise<void> {
  for (const name of names) {
    await useTransfers.getState().download(sessionId, file(name));
  }
}

const done: TransferEvent = { type: "done", path: "/home/me/Downloads/x" };

beforeEach(() => {
  started = [];
  useTransfers.setState({ transfers: {} });
  vi.spyOn(ipc, "sftpDownload").mockImplementation(async (_session, _id, _path, onEvent) => {
    started.push(onEvent);
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useTransfers.setState({ transfers: {} });
});

test("a waiting transfer without a pending entry is passed over, and the next one starts", async () => {
  // A queued transfer whose pending entry is gone can never start: it sits at the head of the queue and must
  // not keep the transfers behind it waiting.
  useTransfers.setState({
    transfers: {
      ghost: { ...newTransfer("ghost", "tab-1", "download", "ghost.txt"), status: "queued" },
    },
  });
  await downloadAll("tab-1", ["a", "b", "c", "d"]);
  expect(statuses()).toEqual(["queued", "running", "running", "running", "queued"]);

  started[0](done);
  await vi.waitFor(() => expect(ipc.sftpDownload).toHaveBeenCalledTimes(4));
  expect(vi.mocked(ipc.sftpDownload).mock.calls[3][2]).toBe("/srv/d");
  expect(statuses()).toEqual(["queued", "done", "running", "running", "running"]);
});

test("one promotion fills every free slot of the tab", async () => {
  await downloadAll("tab-1", ["a", "b", "c", "d", "e"]);
  expect(statuses()).toEqual(["running", "running", "running", "queued", "queued"]);

  // Two slots open at once (two transfers ended without a promotion between them); the next ending must fill
  // both, not just one.
  const a = transferNamed("a");
  const b = transferNamed("b");
  useTransfers.setState((state) => ({
    transfers: {
      ...state.transfers,
      [a.id]: { ...a, status: "done", path: "/home/me/a" },
      [b.id]: { ...b, status: "done", path: "/home/me/b" },
    },
  }));

  started[2](done);
  await vi.waitFor(() => expect(ipc.sftpDownload).toHaveBeenCalledTimes(5));
  expect(vi.mocked(ipc.sftpDownload).mock.calls[3][2]).toBe("/srv/d");
  expect(vi.mocked(ipc.sftpDownload).mock.calls[4][2]).toBe("/srv/e");
  expect(statuses()).toEqual(["done", "done", "done", "running", "running"]);
});
