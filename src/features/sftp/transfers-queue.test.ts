// T68: a tab runs at most MAX_RUNNING_TRANSFERS transfers at a time; the others wait, oldest first.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { RemoteEntry } from "@/bindings/RemoteEntry";
import type { TransferEvent } from "@/bindings/TransferEvent";
import { ipc } from "@/lib/ipc";
import type { Transfer } from "./transfer-model";
import { MAX_RUNNING_TRANSFERS, useTransfers } from "./transfers-store";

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

function named(name: string): Transfer {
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
  vi.spyOn(ipc, "sftpUpload").mockResolvedValue(undefined);
  vi.spyOn(ipc, "transferCancel").mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  useTransfers.setState({ transfers: {} });
});

test("three run, the others wait, and the oldest waiting one starts when a slot frees", async () => {
  expect(MAX_RUNNING_TRANSFERS).toBe(3);
  await downloadAll("tab-1", ["a", "b", "c", "d", "e"]);
  expect(ipc.sftpDownload).toHaveBeenCalledTimes(3);
  expect(statuses()).toEqual(["running", "running", "running", "queued", "queued"]);

  started[0](done);
  await vi.waitFor(() => expect(ipc.sftpDownload).toHaveBeenCalledTimes(4));
  expect(vi.mocked(ipc.sftpDownload).mock.calls[3][2]).toBe("/srv/d");
  expect(statuses()).toEqual(["done", "running", "running", "running", "queued"]);
});

test("each tab has its own slots", async () => {
  await downloadAll("tab-1", ["a", "b", "c", "d"]);
  await downloadAll("tab-2", ["x"]);
  expect(statuses("tab-1")).toEqual(["running", "running", "running", "queued"]);
  expect(statuses("tab-2")).toEqual(["running"]);
  expect(ipc.sftpDownload).toHaveBeenCalledTimes(4);
});

test("a waiting transfer is cancelled without the backend, and never starts", async () => {
  await downloadAll("tab-1", ["a", "b", "c", "d", "e"]);
  await useTransfers.getState().cancel(named("e").id);
  expect(ipc.transferCancel).not.toHaveBeenCalled();
  expect(named("e").status).toBe("cancelled");

  started[0](done);
  await vi.waitFor(() => expect(ipc.sftpDownload).toHaveBeenCalledTimes(4));
  started[1](done);
  started[2](done);
  started[3](done);
  await vi.waitFor(() => expect(named("d").status).toBe("done"));
  expect(ipc.sftpDownload).toHaveBeenCalledTimes(4);
  expect(named("e").status).toBe("cancelled");
});

test("a waiting transfer the backend refuses fails, and the next one starts", async () => {
  await downloadAll("tab-1", ["a", "b", "c", "d", "e"]);
  vi.mocked(ipc.sftpDownload).mockRejectedValueOnce({
    kind: "notFound",
    message: "sftp session",
    detail: null,
  });

  started[0](done);
  await vi.waitFor(() => expect(ipc.sftpDownload).toHaveBeenCalledTimes(5));
  await vi.waitFor(() =>
    expect(statuses()).toEqual(["done", "running", "running", "failed", "running"]),
  );
});

test("a waiting upload tells its caller once when it is cancelled", async () => {
  await downloadAll("tab-1", ["a", "b", "c"]);
  const onDone = vi.fn();
  await useTransfers.getState().upload("tab-1", "/home/me/notes.txt", "/srv", onDone);
  expect(ipc.sftpUpload).not.toHaveBeenCalled();
  expect(named("notes.txt").status).toBe("queued");

  await useTransfers.getState().cancel(named("notes.txt").id);
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onDone.mock.calls[0][0].status).toBe("cancelled");
  expect(ipc.sftpUpload).not.toHaveBeenCalled();
});

test("clearing the finished transfers keeps the waiting ones", async () => {
  await downloadAll("tab-1", ["a", "b", "c", "d"]);
  await useTransfers.getState().cancel(named("d").id);
  await downloadAll("tab-1", ["e"]);
  useTransfers.getState().clearFinished("tab-1");
  expect(statuses()).toEqual(["running", "running", "running", "queued"]);
});
