// The window-close confirmation (T69b): an `AlertDialog` shown while the window has something live to end.
// Same structure and button order as `CloseSessionDialog` — Cancel, then the action. The counts reported are
// the live ones: sessions and transfers keep moving while the dialog is shown, and when everything ends the
// dialog closes itself — there is nothing left to confirm.
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useSessions } from "@/features/sessions/store";
import { useTransfers } from "@/features/sftp/transfers-store";
import { quitBlockers } from "./quit-model";
import { useQuit } from "./quit-store";

/** The window-close confirmation (T69b): open while `pending` is set, cancelled or confirmed from here. */
export function QuitDialog() {
  const { t } = useTranslation();
  const pending = useQuit((state) => state.pending);
  // Raw store data, derived below with `useMemo`: the dialog reports what quitting would end *now*, not the
  // snapshot taken when the window asked to close.
  const sessions = useSessions((state) => state.sessions);
  const layouts = useSessions((state) => state.layouts);
  const transfers = useTransfers((state) => state.transfers);
  const live = useMemo(
    () => quitBlockers(sessions, layouts, transfers),
    [sessions, layouts, transfers],
  );

  useEffect(() => {
    if (pending && live.sessions === 0 && live.transfers === 0) useQuit.getState().cancel();
  }, [pending, live]);

  if (!pending) return null;

  return (
    <AlertDialog open onOpenChange={() => useQuit.getState().cancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("quit.title")}</AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-1">
            {live.sessions > 0 && <span>{t("quit.sessions", { count: live.sessions })}</span>}
            {live.transfers > 0 && <span>{t("quit.transfers", { count: live.transfers })}</span>}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => useQuit.getState().confirm()}>
            {t("quit.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
