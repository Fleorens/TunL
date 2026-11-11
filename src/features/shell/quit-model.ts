// What quitting TunL now would end, before the confirmation asks (T69b). Pure: it only reads its inputs
// (docs/01 §6.1), so the store can call it to decide, and to refresh the counts while the dialog is shown.
import type { TabLayout } from "@/features/sessions/pane-model";
import type { Session, SessionStatus } from "@/features/sessions/session-model";
import type { Transfer, TransferStatus } from "@/features/sftp/transfer-model";

/** What quitting now would end. */
export interface QuitBlockers {
  /** Tabs and panes still connecting or connected. */
  sessions: number;
  /** Transfers not finished: `running` or `queued`. */
  transfers: number;
}

/** A session blocks a quit while it connects or is connected; a transfer while it runs or waits its turn. */
function sessionActive(status: SessionStatus): boolean {
  return status === "connecting" || status === "connected";
}

function transferActive(status: TransferStatus): boolean {
  return status === "running" || status === "queued";
}

/** Count every session of `sessions` and every pane of `layouts` whose status is `connecting` or `connected`,
 *  and every transfer whose status is `running` or `queued`. Pure. */
export function quitBlockers(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  transfers: Readonly<Record<string, Transfer>>,
): QuitBlockers {
  let sessionsCount = 0;
  for (const session of sessions) {
    if (sessionActive(session.status)) sessionsCount++;
  }
  // A split tab keeps its own session in `sessions` and the others in `layouts[id].panes`: count both, once.
  for (const layout of Object.values(layouts)) {
    for (const pane of layout.panes) {
      if (sessionActive(pane.status)) sessionsCount++;
    }
  }

  let transfersCount = 0;
  for (const transfer of Object.values(transfers)) {
    if (transferActive(transfer.status)) transfersCount++;
  }

  return { sessions: sessionsCount, transfers: transfersCount };
}
