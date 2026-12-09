// SFTP transfers: the list of in-flight and finished transfers, and the calls that start, cancel and
// clear them. A tab runs at most MAX_RUNNING_TRANSFERS at a time (T68): the others wait as `queued`, and start
// oldest first when a slot frees. The events come back through a callback (built as a `Channel` only in Tauri,
// T26); this store never builds one itself. Pure store: every state update builds a new value, never mutates.
import { create } from "zustand";
import type { RemoteEntry } from "@/bindings/RemoteEntry";
import type { TransferEvent } from "@/bindings/TransferEvent";
import { notifyError, toAppError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { applyTransferEvent, newTransfer, type Transfer } from "./transfer-model";

/** A transfer's id, and the transfer itself, keyed by id. */
type Transfers = Record<string, Transfer>;

interface TransfersState {
  transfers: Transfers;

  /**
   * Start a download of `entry` on `sessionId`. Resolves once the transfer is registered and started or
   * queued, before the backend call ends: its events keep arriving through the channel afterwards.
   */
  download: (sessionId: string, entry: RemoteEntry) => Promise<void>;
  /**
   * Start an upload of `localPath` to `remoteDir`; call `onDone` when it reaches a final state (T26b).
   * Resolves once the upload is registered and started or queued, before the backend call ends.
   */
  upload: (
    sessionId: string,
    localPath: string,
    remoteDir: string,
    onDone?: (transfer: Transfer) => void,
  ) => Promise<void>;
  /** Cancel the transfer by id (a no-op when it is already finished). */
  cancel: (id: string) => Promise<void>;
  /** Forget every finished transfer of `sessionId`, keeping the running and the waiting ones. */
  clearFinished: (sessionId: string) => void;
}

type SetState = (update: (state: TransfersState) => Partial<TransfersState>) => void;

/** The most transfers one tab runs at a time; the others wait as `queued`, oldest first. */
export const MAX_RUNNING_TRANSFERS = 3;

/**
 * A waiting transfer's record, kept out of the zustand state (docs/01 §6.1): it closes over the ipc call that
 * starts it, which must never be stored. `onDone` is there so a queued upload can still tell its caller once,
 * even if it is cancelled before it ever starts. Keyed by the transfer's id.
 */
type Pending = { start: () => void; onDone?: (transfer: Transfer) => void };
const pending = new Map<string, Pending>();

/** How many transfers of `sessionId` are running right now, ignoring `excludeId` when given (the transfer just added). */
function runningCount(get: () => TransfersState, sessionId: string, excludeId?: string): number {
  return Object.values(get().transfers).filter(
    (transfer) =>
      transfer.sessionId === sessionId &&
      transfer.status === "running" &&
      transfer.id !== excludeId,
  ).length;
}

/**
 * The oldest `queued` transfer of `sessionId` that can still start, in creation order: the `transfers` record
 * keeps insertion order, so `Object.values` yields oldest first (do not sort by id). A queued transfer whose
 * `pending` entry is gone can never start, so it is passed over and the next one takes its place.
 */
function nextQueued(get: () => TransfersState, sessionId: string): Transfer | undefined {
  return Object.values(get().transfers).find(
    (transfer) =>
      transfer.sessionId === sessionId && transfer.status === "queued" && pending.has(transfer.id),
  );
}

/**
 * Fill the free slots of `sessionId`: while the tab runs fewer than MAX_RUNNING_TRANSFERS, start the oldest
 * waiting transfer that can still start. A queued transfer whose `pending` entry is gone can never start (its
 * ipc closure is lost), so it is passed over and the next one takes its place: a slot is never left empty
 * while another waiting transfer could run. `launch` marks the transfer running synchronously and drops its
 * pending entry, so every pass makes progress and the loop ends.
 */
function promote(get: () => TransfersState, sessionId: string): void {
  while (runningCount(get, sessionId) < MAX_RUNNING_TRANSFERS) {
    const queued = nextQueued(get, sessionId);
    if (!queued) return;
    const entry = pending.get(queued.id);
    if (!entry) return;
    entry.start();
  }
}

/**
 * The event handler of transfer `id`: apply each event to the stored transfer, ignore events of a transfer already
 * cleared, call `onDone` once when it goes from `running` to a final state, then start the next waiting transfer of
 * the same tab.
 */
function eventApplier(
  set: SetState,
  get: () => TransfersState,
  id: string,
  onDone?: (transfer: Transfer) => void,
): (event: TransferEvent) => void {
  return (event) => {
    const before = get().transfers[id];
    if (!before) return;
    const next = applyTransferEvent(before, event);
    if (next === before) return;
    set((state) => ({ transfers: { ...state.transfers, [id]: next } }));
    if (before.status === "running" && next.status !== "running") {
      onDone?.(next);
      promote(get, before.sessionId);
    }
  };
}

/**
 * Start the ipc call of transfer `id`: mark it running if it was waiting, call the backend, and on a rejection turn
 * it into a `failed` event (so the panel never leaves it hanging). A transfer is `pending` only while it waits, so
 * its entry is dropped here.
 */
function launch(
  set: SetState,
  get: () => TransfersState,
  id: string,
  onDone: ((transfer: Transfer) => void) | undefined,
  beginIpc: (apply: (event: TransferEvent) => void) => Promise<void>,
): void {
  const apply = eventApplier(set, get, id, onDone);
  pending.delete(id);
  const current = get().transfers[id];
  // The transfer was cleared from the store in the meantime: there is nothing to start, and no entry to write.
  if (!current) return;
  // A deferred start must never run a transfer that was cancelled in the meantime; a running one (started at once)
  // needs no re-mark.
  if (current.status !== "running" && current.status !== "queued") return;
  if (current.status !== "running") {
    set((state) => ({
      transfers: { ...state.transfers, [id]: { ...current, status: "running" } },
    }));
  }
  beginIpc(apply).catch((error) => {
    // An ipc rejection becomes a `failed` event of the transfer, so the panel never leaves it hanging.
    apply({ type: "failed", error: toAppError(error) });
  });
}

/**
 * Store a new transfer and decide whether it starts at once or waits: when the tab already runs
 * MAX_RUNNING_TRANSFERS, it waits as `queued` and no ipc call is made, otherwise it starts immediately.
 */
function enqueue(
  set: SetState,
  get: () => TransfersState,
  id: string,
  sessionId: string,
  beginIpc: (apply: (event: TransferEvent) => void) => Promise<void>,
  onDone: ((transfer: Transfer) => void) | undefined,
): void {
  if (runningCount(get, sessionId, id) < MAX_RUNNING_TRANSFERS) {
    launch(set, get, id, onDone, beginIpc);
    return;
  }
  set((state) => ({
    transfers: { ...state.transfers, [id]: { ...state.transfers[id], status: "queued" } },
  }));
  pending.set(id, { start: () => launch(set, get, id, onDone, beginIpc), onDone });
}

export const useTransfers = create<TransfersState>()((set, get) => ({
  transfers: {},

  async download(sessionId, entry) {
    const id = crypto.randomUUID();
    const initial = newTransfer(id, sessionId, "download", entry.name);
    set((state) => ({ transfers: { ...state.transfers, [id]: initial } }));
    enqueue(
      set,
      get,
      id,
      sessionId,
      (apply) => ipc.sftpDownload(sessionId, id, entry.path, apply),
      undefined,
    );
  },

  async upload(sessionId, localPath, remoteDir, onDone) {
    const id = crypto.randomUUID();
    const name = localPath.slice(localPath.lastIndexOf("/") + 1);
    const initial = newTransfer(id, sessionId, "upload", name);
    set((state) => ({ transfers: { ...state.transfers, [id]: initial } }));
    enqueue(
      set,
      get,
      id,
      sessionId,
      (apply) => ipc.sftpUpload(sessionId, id, localPath, remoteDir, apply),
      onDone,
    );
  },

  async cancel(id) {
    const transfer = get().transfers[id];
    if (!transfer) return;
    // A queued transfer never reached the backend, so it is cancelled without it and never starts.
    if (transfer.status === "queued") {
      const onDone = pending.get(id)?.onDone;
      pending.delete(id);
      const cancelled: Transfer = { ...transfer, status: "cancelled" };
      set((state) => ({ transfers: { ...state.transfers, [id]: cancelled } }));
      onDone?.(cancelled);
      return;
    }
    if (transfer.status === "running") {
      try {
        await ipc.transferCancel(id);
      } catch (error) {
        notifyError(error);
      }
    }
  },

  clearFinished(sessionId) {
    set((state) => {
      const next: Transfers = {};
      for (const [key, transfer] of Object.entries(state.transfers)) {
        // Keep this session's running and waiting transfers; forget its finished ones.
        if (
          transfer.sessionId === sessionId &&
          transfer.status !== "running" &&
          transfer.status !== "queued"
        )
          continue;
        next[key] = transfer;
      }
      return { transfers: next };
    });
  },
}));
