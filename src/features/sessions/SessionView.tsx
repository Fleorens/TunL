// One session tab. The section is hidden while another tab is active; its panes stay mounted so they are back
// when you return. An SSH tab lays its panes out (T64b): the layout renders the slots, and each pane's body is
// rendered by a portal into its own host element, which the slots move around without remounting the terminal.
import { useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { PaneBody } from "./PaneBody";
import { PaneLayoutView } from "./PaneLayoutView";
import { dropPaneHost, paneHost } from "./pane-hosts";
import { type PaneNode, paneIds } from "./pane-model";
import type { Session } from "./session-model";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";

/** The tab's panes (one for an SFTP or RDP tab), in a section named after the tab. */
export function SessionView({ session, active }: { session: Session; active: boolean }) {
  // An SSH tab renders only once it has a port (its first pane's terminal needs it).
  if (session.kind === "ssh" && !getSessionPort(session.id)) return null;
  return (
    <section aria-label={session.title} hidden={!active} className="flex h-full flex-col">
      {session.kind === "ssh" ? (
        <SshPanes session={session} active={active} />
      ) : (
        <PaneBody session={session} focused={active} visible={active} />
      )}
    </section>
  );
}

/** A terminal tab's layout, and the body of each of its panes, portaled into the pane's host element. */
function SshPanes({ session, active }: { session: Session; active: boolean }) {
  const layout = useSessions((state) => state.layouts[session.id]);
  // A tab without a layout has one pane: itself.
  const tree = useMemo<PaneNode>(
    () => layout?.tree ?? { type: "pane", id: session.id },
    [layout, session.id],
  );
  const ids = useMemo(() => paneIds(tree), [tree]);
  const activePane = layout?.activePane ?? session.id;
  const panes = layout?.panes ?? [];
  usePaneHostCleanup(ids);

  return (
    <div className="min-h-0 flex-1">
      <PaneLayoutView tabId={session.id} node={tree} ids={ids} activePane={activePane} />
      {ids.map((id) => {
        const pane = id === session.id ? session : panes.find((p) => p.id === id);
        if (!pane) return null;
        return createPortal(
          <PaneBody session={pane} focused={active && id === activePane} visible={active} />,
          paneHost(id),
          id,
        );
      })}
    </div>
  );
}

/** Drop the host element of a pane gone from the tree, and of every pane once the tab is gone. */
function usePaneHostCleanup(ids: readonly string[]): void {
  const kept = useRef<readonly string[]>([]);
  const mounted = useRef(false);
  useEffect(() => {
    for (const id of kept.current) if (!ids.includes(id)) dropPaneHost(id);
    kept.current = ids;
  }, [ids]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const gone = kept.current;
      // StrictMode remounts at once: drop the hosts only if the tab is still unmounted afterwards, or a new
      // host would replace the one its terminal lives in.
      setTimeout(() => {
        if (!mounted.current) for (const id of gone) dropPaneHost(id);
      });
    };
  }, []);
}
