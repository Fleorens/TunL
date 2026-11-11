# T68 — SFTP transfers: at most three at once per tab, the rest wait

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T67 |
| **Read first** | `docs/04-ecrans.md` §6 (SFTP tab, transfers panel); `tasks/T26c-transferts-front.md` § « Contrat » |
| **Deliverable** | `src/features/sftp/transfer-model.ts`, `transfers-store.ts`, `TransfersPanel.tsx`, `en.json` / `fr.json`; `src/features/sftp/transfers-queue.test.ts` |

## Why

Since T54 one can select many files and download them at once, and a drop can bring many files. Each one starts its
own backend transfer **immediately** (`downloadMany` loops over `download`): 300 selected files are 300 transfers
running together on one SFTP channel, 300 remote files open at once (a server caps open handles), and a panel where
nothing finishes for a long time (read in the code, global review of 2026-11-09, not measured).

The fix is in the frontend store only: a tab runs at most three transfers at a time, the others wait their turn.
The Rust engine does not change.

## Reuse (do not rewrite)

- `newTransfer`, `applyTransferEvent`, `percentOf` (`transfer-model.ts`), `eventApplier` (`transfers-store.ts`).
- `ipc.sftpDownload`, `ipc.sftpUpload`, `ipc.transferCancel`: unchanged, and so is `ipc-mock`.
- How `session-ports.ts` keeps live objects out of the zustand state: a module-level `Map`.

## Contract

### Model

```ts
/** `queued`: created, waiting for a free slot of its tab; nothing was asked of the backend yet. */
export type TransferStatus = "queued" | "running" | "done" | "failed" | "cancelled";
```

`newTransfer` still returns a `running` transfer (T26c's tests). `applyTransferEvent` is unchanged: a `queued`
transfer ignores events, like a finished one.

### Store

```ts
/** The most transfers one tab runs at a time; the others wait as `queued`, oldest first. */
export const MAX_RUNNING_TRANSFERS = 3;
```

- `download` and `upload`: when the tab (`sessionId`) already has `MAX_RUNNING_TRANSFERS` transfers `running`, the
  new transfer is stored as `queued` and **no ipc call is made**. Otherwise it starts at once, as today.
- When a transfer of a tab reaches a final state (`done`, `failed`, `cancelled`), the **oldest** `queued` transfer of
  that tab starts: it becomes `running`, then its ipc call is made. A rejected ipc call makes it `failed`, as today,
  and the next one in line starts.
- Each tab has its own three slots: a tab's queue never waits for another tab.
- `cancel(id)` on a `queued` transfer: it becomes `cancelled`, `ipc.transferCancel` is **not** called, and it never
  starts. `cancel` on a `running` transfer is unchanged.
- `onDone` of an upload is called exactly once, when the transfer reaches a final state, including a `queued` one
  that is cancelled.
- `clearFinished(sessionId)` keeps `queued` and `running` transfers.

### Panel

- A `queued` row shows the text `sftp.transfers.queued` where a running row shows its progress, and keeps its
  cancel button (same label as today).
- "Clear finished" is offered when at least one transfer of the tab is `done`, `failed` or `cancelled` (not when all
  are `queued` or `running`).

### Texts

| Key | en | fr |
|---|---|---|
| `sftp.transfers.queued` | `Waiting` | `En attente` |

## Pitfalls

- What starts a waiting transfer (its ipc call) is a function: keep it in a module-level `Map<string, …>`, never in
  the zustand state. Remove the entry when the transfer starts or is cancelled, and clear what belongs to a tab in
  `clearFinished` only if it is no longer `queued`.
- "Oldest first" is the creation order: the `transfers` record keeps its insertion order, do not sort by id.
- Count `running` transfers **per `sessionId`**, at the moment a transfer is added and each time one ends.
- A folder transfer (T55, T56) is one transfer: it takes one slot.
- `TransferStatus` gains a member: every `switch` or comparison on the status must still compile and still treat
  `queued` as "not finished" (`TransfersPanel.tsx`, `use-entry-actions.ts`, `SftpExplorer.tsx`).
- Do not change `use-entry-actions.ts`'s loops: they may keep calling `download` once per file.

## Contract tests

### `src/features/sftp/transfers-queue.test.ts`

```ts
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
```

## Steps

1. The test: `node scripts/contract-tests.mjs T68`.
2. The model (`TransferStatus`), then the store: `npx vitest run src/features/sftp`.
3. The panel and the two texts: `npm run typecheck`, then
   `npx playwright test e2e/sftp-transfers.spec.ts e2e/sftp-multi.spec.ts e2e/sftp-upload.spec.ts`.
4. `npm run format`, `npm run review`, checkboxes, status, commit
   `feat: SFTP transfers wait their turn, three at a time per tab (T68)`.

## Acceptance criteria

- [ ] `npm run review` passes, and `node scripts/contract-tests.mjs T68 --check` prints `OK` everywhere.
- [ ] `git diff --stat` shows no file under `src-tauri/` and no change to `src/lib/ipc.ts` or `src/lib/mock/`.
- [ ] `wc -l src/features/sftp/transfers-store.ts`: 400 lines at most.
- [ ] No new `project-rules: allow` exception.
- [ ] A waiting row reads "Waiting" ("En attente" in French) and its cancel button sits where a running row's does.

## For Florian to look at

In the real app, on a slow link: select about ten files, download them. Three progress bars move, the others read
"En attente" and start one by one; cancelling a waiting one removes it from the line.
