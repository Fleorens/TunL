// The window-close confirmation (T69b): whether the window may close now, or what a quit would end while the
// dialog is shown. Not a pure store, by design: `request` reads the sessions, transfers and settings stores to
// decide, and `confirm` drops the window through `ipc.windowDestroy`. Only `pending` is state here.

import type { StoreApi, UseBoundStore } from "zustand";
import { create } from "zustand";
import { useSessions } from "@/features/sessions/store";
import { useSettings } from "@/features/settings/store";
import { useTransfers } from "@/features/sftp/transfers-store";
import { notifyError } from "@/lib/errors";
import { ipc } from "@/lib/ipc";
import { type QuitBlockers, quitBlockers } from "./quit-model";

/** Reads the live blockers: every live session/pane and every unfinished transfer. */
function blockersNow(): QuitBlockers {
  const { sessions, layouts } = useSessions.getState();
  const { transfers } = useTransfers.getState();
  return quitBlockers(sessions, layouts, transfers);
}

/** The window-close confirmation (T69b). */
interface QuitState {
  /** What the pending quit would end, while the confirmation is shown; else null. */
  pending: QuitBlockers | null;
  /** The window asks to close. `true`: let it close now. `false`: keep it open, the confirmation is shown. */
  request: () => boolean;
  /** Quit anyway: hide the confirmation, then destroy the window (`ipc.windowDestroy`). */
  confirm: () => Promise<void>;
  /** Stay: hide the confirmation. */
  cancel: () => void;
}

/** The window-close confirmation (T69b). */
export const useQuit: UseBoundStore<StoreApi<QuitState>> = create<QuitState>()((set, get) => ({
  pending: null,

  request: () => {
    // The confirmation is already shown: keep the window open, refresh the counts it reports.
    if (get().pending) {
      set({ pending: blockersNow() });
      return false;
    }
    // The same setting guards a tab close: off, the window closes without asking.
    const confirm = useSettings.getState().settings?.ui.confirmCloseActiveSession === true;
    if (!confirm) return true;
    // Nothing live: nothing to lose, close at once.
    const blockers = blockersNow();
    if (blockers.sessions === 0 && blockers.transfers === 0) return true;
    set({ pending: blockers });
    return false;
  },

  confirm: async () => {
    set({ pending: null });
    // T69 ends the sessions on the Rust side; here the frontend only drops the window.
    await ipc.windowDestroy().catch(notifyError);
  },

  cancel: () => {
    set({ pending: null });
  },
}));
