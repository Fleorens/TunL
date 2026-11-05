// One pane of a session tab (T64b, taken out of `SessionView`): the terminal, always mounted, plus one overlay for
// its status (connecting, error, ended). A tab that is not split has one pane: itself.
import { Check, Loader2, ShieldAlert, Unplug, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { ErrorKind } from "@/bindings/ErrorKind";
import { Button } from "@/components/ui/button";
import { useConnections } from "@/features/connections/store";
import { HostKeyChangedCard } from "@/features/prompts/HostKeyChangedCard";
import { RdpCard } from "@/features/rdp/RdpCard";
import { RdpMissingCard } from "@/features/rdp/RdpMissingCard";
import { SftpExplorer } from "@/features/sftp/SftpExplorer";
import { useUi } from "@/features/shell/ui-store";
import { TerminalView } from "@/features/terminal/TerminalView";
import { describeError } from "@/lib/errors";
import { paneIds } from "./pane-model";
import { tabOfRun } from "./runs";
import { type Session, type SessionStepView, stepKey } from "./session-model";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { TunnelAnimation } from "./TunnelAnimation";

/** The help phrase of the error card, per error kind, or null when the kind has none. A Record keeps it exhaustive: a new Rust kind breaks the build here until it is listed. */
type HintKey =
  | "sessions.error.hints.network"
  | "sessions.error.hints.timeout"
  | "sessions.error.hints.auth"
  | "sessions.error.hints.cancelled";

const ERROR_HINTS: Record<ErrorKind, HintKey | null> = {
  notFound: null,
  validation: null,
  io: null,
  store: null,
  secret: null,
  network: "sessions.error.hints.network",
  timeout: "sessions.error.hints.timeout",
  auth: "sessions.error.hints.auth",
  hostKeyRejected: null,
  hostKeyChanged: null,
  cancelled: "sessions.error.hints.cancelled",
  sftp: null,
  rdpClientMissing: null,
  rdp: null,
  wol: null,
  inUse: null,
  internal: null,
};

/** One pane's body: its terminal (or explorer, or RDP card), the overlay matching its status, and the end banner.
 *  `focused`: the pane has the keyboard (the terminal fits and takes the focus); `visible`: its tab is shown. */
export function PaneBody({
  session,
  focused,
  visible,
}: {
  session: Session;
  focused: boolean;
  visible: boolean;
}) {
  const sessionPort = getSessionPort(session.id);
  const port = sessionPort?.port ?? null;
  // Edit connection only while the saved connection still exists (it may have been deleted since).
  const editable = useConnections((state) =>
    state.connections.some((c) => c.id === session.connectionId),
  );
  // Is this pane one of several in its tab? A split tab closes its pane; a single-pane tab keeps the old flow.
  const layouts = useSessions((state) => state.layouts);
  const sessions = useSessions((state) => state.sessions);
  const tabId = useMemo(
    () => tabOfRun(sessions, layouts, session.id),
    [sessions, layouts, session.id],
  );
  const split = useMemo(() => {
    const layout = tabId ? layouts[tabId] : undefined;
    return !!layout && paneIds(layout.tree).length >= 2;
  }, [tabId, layouts]);

  // Close the pane (with a confirmation when it is connected), or the whole tab for a single-pane tab.
  const close = (): void => {
    const state = useSessions.getState();
    if (split && tabId) state.requestClosePane(tabId, session.id);
    else state.requestClose(session.id);
  };
  // A new attempt on this pane or tab, with a fresh backend run.
  const reconnect = (): void => useSessions.getState().reconnect(session.id);
  // An SSH pane renders its terminal only once it has a port; an SFTP tab has none and renders the
  // explorer only when connected (the home is not ready before then, under the overlays and banner).
  if (session.kind === "ssh" && !port) return null;
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="relative min-h-0 flex-1">
        {session.kind === "ssh" && port ? (
          <TerminalView
            port={port}
            sessionId={session.id}
            active={focused}
            connected={session.status === "connected"}
          />
        ) : session.kind === "sftp" ? (
          session.status === "connected" ? (
            <SftpExplorer key={session.runId} sessionId={session.runId} active={visible} />
          ) : null
        ) : session.kind === "rdp" ? (
          session.status === "connected" || session.status === "closed" ? (
            <RdpCard key={`rdp-${session.runId}`} session={session} />
          ) : null
        ) : null}
        <AnimatePresence>
          {session.status === "connecting" && (
            <ConnectingOverlay key="connecting" session={session} onClose={close} />
          )}
          {session.status === "error" &&
            (session.error?.kind === "rdpClientMissing" ? (
              <RdpMissingCard key="missing" onRetry={reconnect} onClose={close} />
            ) : (
              <SessionErrorCard
                key="error"
                session={session}
                onRetry={reconnect}
                onEdit={editable ? edit(session.connectionId) : null}
                onClose={close}
              />
            ))}
        </AnimatePresence>
      </div>
      {session.kind !== "rdp" && session.status === "closed" && (
        <ClosedBanner code={session.exitStatus} onReconnect={reconnect} />
      )}
    </div>
  );
}

/** Edit the saved connection this pane is on, while it still exists. */
function edit(connectionId: string | null): (() => void) | null {
  if (!connectionId) return null;
  return () => useUi.getState().openEditor({ mode: "edit", id: connectionId });
}

/** The connecting card: the steps of this attempt, each started, done, or failed, with a Cancel. */
function ConnectingOverlay({ session, onClose }: { session: Session; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <motion.div
      role="status"
      aria-live="polite"
      className="absolute inset-0 flex h-full w-full items-center justify-center bg-background/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
    >
      <div className="flex w-80 max-w-[calc(100%-2rem)] flex-col rounded-lg glass shadow-elevated p-5">
        <TunnelAnimation protocol={session.kind} />
        <p className="mt-3 text-sm font-medium">
          {t("sessions.connecting", { name: session.title })}
        </p>
        <ul className="mt-3 flex flex-col gap-1.5 text-sm">
          {session.steps.map((step) => (
            <StepLine key={`${step.step}:${step.label}`} step={step} />
          ))}
        </ul>
        <Button variant="outline" size="sm" onClick={onClose} className="mt-3 self-end">
          {t("sessions.cancel")}
        </Button>
      </div>
    </motion.div>
  );
}

/** One step line: an icon for its state, then its translated label. */
function StepLine({ step }: { step: SessionStepView }) {
  const { t } = useTranslation();
  const icon =
    step.state === "started" ? (
      <Loader2 className="size-4 animate-spin" />
    ) : step.state === "done" ? (
      <Check className="size-4 draw-in" />
    ) : (
      <X className="size-4 text-destructive" />
    );
  return (
    <li className="flex items-center gap-2">
      <span aria-hidden className="inline-flex size-4 items-center justify-center">
        {icon}
      </span>
      <span className="min-w-0 truncate">{t(stepKey(step), { label: step.label })}</span>
    </li>
  );
}

/** The error card: which step failed, how to fix it, an expandable detail, and Close / Edit / Retry. */
function SessionErrorCard({
  session,
  onRetry,
  onEdit,
  onClose,
}: {
  session: Session;
  onRetry: () => void;
  onEdit: (() => void) | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const error = session.error;
  if (!error) return null;
  // A changed host key has its own card: explain the refusal, offer to remove the old key, reconnect.
  if (error.detail?.type === "hostKeyChanged") {
    return (
      <HostKeyChangedCard
        name={session.title}
        detail={error.detail}
        onReconnect={onRetry}
        onClose={onClose}
      />
    );
  }
  const hostKey = error.kind === "hostKeyRejected" || error.kind === "hostKeyChanged";
  const hintKey = ERROR_HINTS[error.kind];
  return (
    <motion.div
      role="alert"
      className="absolute inset-0 flex h-full w-full items-center justify-center bg-background/60"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
    >
      <div className="flex w-80 max-w-[calc(100%-2rem)] flex-col gap-3 rounded-lg glass shadow-elevated p-5">
        <div className="flex items-center gap-2">
          {hostKey ? <ShieldAlert className="size-4" /> : <Unplug className="size-4" />}
          <p className="text-sm font-medium">{describeError(error).title}</p>
        </div>
        <ul className="flex max-h-38 flex-col gap-1.5 overflow-y-auto text-sm">
          {session.steps.map((step) => (
            <StepLine key={`${step.step}:${step.label}`} step={step} />
          ))}
        </ul>
        {hintKey && <p className="text-sm text-muted-foreground">{t(hintKey)}</p>}
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen((current) => !current)}
          className="self-start text-muted-foreground"
        >
          {t("sessions.error.details")}
        </Button>
        {open && (
          <p className="font-mono text-xs break-words whitespace-pre-wrap text-muted-foreground">
            {error.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            {t("sessions.error.close")}
          </Button>
          {onEdit && (
            <Button variant="outline" size="sm" onClick={onEdit}>
              {t("sessions.error.edit")}
            </Button>
          )}
          <Button size="sm" onClick={onRetry}>
            {t("sessions.error.retry")}
          </Button>
        </div>
      </div>
    </motion.div>
  );
}

/** The end banner under the terminal: the exit code, and a Reconnect. The terminal keeps its last line visible. */
function ClosedBanner({ code, onReconnect }: { code: number | null; onReconnect: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-3 py-1.5 text-xs">
      <span className="min-w-0 truncate text-muted-foreground">
        {code === null ? t("sessions.closed.withoutCode") : t("sessions.closed.withCode", { code })}
      </span>
      <Button variant="outline" size="xs" onClick={onReconnect}>
        {t("sessions.reconnect")}
      </Button>
    </div>
  );
}
