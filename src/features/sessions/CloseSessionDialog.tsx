// The close confirmation: shown while tabs are waiting for it (`closing` set), cancelled or confirmed from here.
import { useTranslation } from "react-i18next";
import { useShallow } from "zustand/react/shallow";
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
import { useSessions } from "./store";

/** The close confirmation: shown while tabs (`closing`) or one pane (`closingPane`) wait for it, cancelled or confirmed from here. */
export function CloseSessionDialog() {
  const { t } = useTranslation();
  const closing = useSessions((state) => state.closing);
  const closingPane = useSessions((state) => state.closingPane);
  // The tab the pane is one of: its title names the pane in the confirmation.
  const paneTitle = useSessions(
    (state) => state.sessions.find((session) => session.id === closingPane?.tabId)?.title ?? "",
  );
  const sessions = useSessions(
    useShallow((state) =>
      closing ? state.sessions.filter((session) => closing.includes(session.id)) : [],
    ),
  );
  // One pane of a split tab: close just that pane, ending its own session.
  if (closingPane) {
    return (
      <AlertDialog open onOpenChange={() => useSessions.getState().cancelClosePane()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("sessions.confirmClose.titlePane", { name: paneTitle })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("sessions.confirmClose.descriptionPane")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => useSessions.getState().confirmClosePane()}>
              {t("sessions.confirmClose.confirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    );
  }
  if (closing === null || closing.length === 0 || sessions.length === 0) return null;

  return (
    <AlertDialog open onOpenChange={() => useSessions.getState().cancelClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {sessions.length === 1
              ? t("sessions.confirmClose.title", { name: sessions[0].title })
              : t("sessions.confirmClose.titleMany", { count: sessions.length })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {sessions.length === 1
              ? t("sessions.confirmClose.description")
              : t("sessions.confirmClose.descriptionMany")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={() => useSessions.getState().confirmClose()}>
            {t("sessions.confirmClose.confirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
