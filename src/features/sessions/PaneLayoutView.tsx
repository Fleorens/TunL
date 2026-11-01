// The layout of a terminal tab's panes (T64b): a split is two resizable panels, a pane an empty slot. Each slot
// moves its pane's host element (`paneHost`) into itself on mount and never removes it: the pane's body, rendered
// by a portal into that element, keeps its terminal alive when the tree changes around it.
import { useLayoutEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { cn } from "@/lib/utils";
import { paneHost } from "./pane-hosts";
import type { PaneNode } from "./pane-model";
import { useSessions } from "./store";

interface PaneLayoutViewProps {
  tabId: string;
  node: PaneNode;
  /** Every pane id of the tab, in reading order. */
  ids: readonly string[];
  activePane: string;
}

/** A pane's slot, or a split of two layouts side by side (`right`) or stacked (`down`). */
export function PaneLayoutView({ tabId, node, ids, activePane }: PaneLayoutViewProps) {
  if (node.type === "pane") {
    return <PaneSlot tabId={tabId} id={node.id} ids={ids} activePane={activePane} />;
  }
  return (
    <ResizablePanelGroup orientation={node.direction === "right" ? "horizontal" : "vertical"}>
      <ResizablePanel defaultSize="50%" minSize="15%">
        <PaneLayoutView tabId={tabId} node={node.first} ids={ids} activePane={activePane} />
      </ResizablePanel>
      <ResizableHandle />
      <ResizablePanel defaultSize="50%" minSize="15%">
        <PaneLayoutView tabId={tabId} node={node.second} ids={ids} activePane={activePane} />
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

/** One pane's slot. With two panes or more: a named group, the focused one ringed. Alone: a bare slot. */
function PaneSlot({
  tabId,
  id,
  ids,
  activePane,
}: {
  tabId: string;
  id: string;
  ids: readonly string[];
  activePane: string;
}) {
  const { t } = useTranslation();
  // A state ref: the slot is a bare div or a fieldset, and the effect runs again when it changes.
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  // Native listeners: the body is portaled, so its React events bubble to `SessionView`, not to this slot.
  useLayoutEffect(() => {
    if (!slot) return;
    slot.appendChild(paneHost(id));
    const focus = () => {
      const state = useSessions.getState();
      // Already focused: no new state (a click fires both pointerdown and focusin).
      if (state.activeId === tabId && state.layouts[tabId]?.activePane === id) return;
      state.focusPane(tabId, id);
    };
    slot.addEventListener("pointerdown", focus);
    slot.addEventListener("focusin", focus);
    return () => {
      slot.removeEventListener("pointerdown", focus);
      slot.removeEventListener("focusin", focus);
    };
  }, [slot, tabId, id]);

  if (ids.length < 2) return <div ref={setSlot} className="h-full w-full" />;
  const active = id === activePane;
  return (
    // A fieldset is a group: it names the pane for a screen reader ("Pane 2 of 3").
    <fieldset
      ref={setSlot}
      aria-label={t("panes.label", { index: ids.indexOf(id) + 1, count: ids.length })}
      data-active={active ? "true" : "false"}
      // The ring sits on a layer above the terminal (whose opaque background would hide an inset shadow), and
      // takes no room, so the text does not move.
      className={cn(
        "relative m-0 h-full w-full min-w-0 p-0",
        active &&
          "after:pointer-events-none after:absolute after:inset-0 after:z-10 after:ring-1 after:ring-inset after:ring-ring",
      )}
    />
  );
}
