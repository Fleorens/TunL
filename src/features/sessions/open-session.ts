// The single entry point to open a session from anywhere (sidebar double-click, home card, palette).
// SFTP opens a real explorer tab; a saved RDP connection opens an RDP tab (T28b); everything else opens a real SSH tab.
import { toast } from "sonner";
import type { Connection } from "@/bindings/Connection";
import type { SessionTarget } from "@/bindings/SessionTarget";
import { formatQuickTarget, type QuickTarget } from "@/features/palette/quick-connect";
import { i18n } from "@/i18n";
import { besideTitle } from "./beside-title";
import { quickTitle, type Session } from "./session-model";
import { hasControlChar } from "./shell-quote";
import { useSessions } from "./store";

/**
 * Opening a saved connection: SFTP opens a real explorer tab, RDP opens a real tab, SSH opens a real tab. Returns
 * the new tab's id.
 */
export function openSession(connection: Connection, kind?: "terminal" | "sftp"): string {
  const target: SessionTarget = { type: "saved", connectionId: connection.id };
  if (kind === "sftp") return useSessions.getState().open(target, connection.name, "sftp");
  if (connection.settings.protocol === "rdp") {
    return useSessions.getState().open(target, connection.name, "rdp");
  }
  return useSessions.getState().open(target, connection.name);
}

/**
 * Opening an address typed on the fly: a real tab titled like the command line it came from. Both protocols
 * come here: an RDP address opens an RDP tab, an SSH address opens a shell. An RDP tab is titled by
 * `formatQuickTarget` (default port 3389), an SSH tab by `quickTitle` as before.
 */
export function openQuickSession(target: QuickTarget): void {
  useSessions
    .getState()
    .open(
      { type: "quick", host: target.host, port: target.port, username: target.username },
      target.protocol === "rdp" ? formatQuickTarget(target) : quickTitle(target),
      target.protocol === "rdp" ? "rdp" : "ssh",
    );
}

/**
 * Open an SFTP tab on an already-open SSH tab's target. Used from a tab's right-click menu and from the palette for
 * the active terminal tab.
 */
export function openSftpFrom(session: Session): void {
  useSessions.getState().open(session.target, besideTitle(session), "sftp");
}

/**
 * Open an SSH tab on an SFTP tab's target, already `cd`-ed into `dir` (the SFTP toolbar's "Open a terminal here").
 * A `dir` with a control character is never typed into the shell: the tab opens in the home folder, with a toast.
 */
export function openTerminalFrom(session: Session, dir: string): void {
  const unsafe = hasControlChar(dir);
  if (unsafe) toast.warning(i18n.t("sftp.openTerminalUnsafe"));
  useSessions
    .getState()
    .open(session.target, besideTitle(session), "ssh", unsafe ? undefined : { dir });
}
