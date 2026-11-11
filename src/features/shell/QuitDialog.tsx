// The window-close confirmation (T69b): an `AlertDialog` shown while the window has something live to end.
// Same structure and button order as `CloseSessionDialog` — Cancel, then the action.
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
import { useQuit } from "./quit-store";

/** The window-close confirmation (T69b): open while `pending` is set, cancelled or confirmed from here. */
export function QuitDialog() {
  const { t } = useTranslation();
  const pending = useQuit((state) => state.pending);
  if (!pending) return null;

  return (
    <AlertDialog open onOpenChange={() => useQuit.getState().cancel()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("quit.title")}</AlertDialogTitle>
          <AlertDialogDescription className="flex flex-col gap-1">
            {pending.sessions > 0 && <span>{t("quit.sessions", { count: pending.sessions })}</span>}
            {pending.transfers > 0 && (
              <span>{t("quit.transfers", { count: pending.transfers })}</span>
            )}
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
