// The tree of a split tab's panes: one pane, or a split in two, each side a layout itself (T64).
// Pure: every function builds a new tree and never mutates the one it receives (docs/02 §D17).
import type { Session } from "./session-model";

/** Side by side (`right`: the new pane on the right) or stacked (`down`: the new pane below). */
export type SplitDirection = "right" | "down";

/** A tab's layout: one pane, or a split in two, each side a layout itself. */
export type PaneNode =
  | { type: "pane"; id: string }
  | { type: "split"; direction: SplitDirection; first: PaneNode; second: PaneNode };

/** A split tab: its tree (whose leaves are the tab's own id and the ids of `panes`), the focused pane, and the
 *  sessions of the panes other than the tab itself. */
export interface TabLayout {
  tree: PaneNode;
  activePane: string;
  panes: readonly Session[];
}

/** The most panes one tab holds. */
export const MAX_PANES = 4;

/** The pane ids in reading order (the first side before the second). */
export function paneIds(node: PaneNode): string[] {
  if (node.type === "pane") return [node.id];
  return [...paneIds(node.first), ...paneIds(node.second)];
}

function leaf(id: string): PaneNode {
  return { type: "pane", id };
}

/**
 * `id` replaced by a split of `direction`: `id` first, `newId` second. Unknown `id`: `node` itself.
 * The search stops at the first match, so `id` must be unique in the tree.
 */
export function splitPane(
  node: PaneNode,
  id: string,
  direction: SplitDirection,
  newId: string,
): PaneNode {
  const result = splitInto(node, id, direction, newId);
  return result ?? node;
}

function splitInto(
  node: PaneNode,
  id: string,
  direction: SplitDirection,
  newId: string,
): PaneNode | null {
  if (node.type === "pane") {
    return node.id === id ? splitNode(id, direction, newId) : null;
  }
  const first = splitInto(node.first, id, direction, newId);
  const second = splitInto(node.second, id, direction, newId);
  if (first === null && second === null) return null;
  return { ...node, first: first ?? node.first, second: second ?? node.second };
}

function splitNode(id: string, direction: SplitDirection, newId: string): PaneNode {
  return { type: "split", direction, first: leaf(id), second: leaf(newId) };
}

/**
 * Without `id`: its sibling takes the place of their split. The last pane: `null`. Unknown `id`: `node` itself.
 */
export function removePane(node: PaneNode, id: string): PaneNode | null {
  return removeInto(node, id);
}

function removeInto(node: PaneNode, id: string): PaneNode | null {
  if (node.type === "pane") return node.id === id ? null : node;
  const first = removeInto(node.first, id);
  const second = removeInto(node.second, id);
  if (first === null) return second;
  if (second === null) return first;
  if (first === node.first && second === node.second) return node;
  return { ...node, first, second };
}

/** The pane `delta` steps from `id` in reading order, wrapping around. Unknown `id`: the first pane. */
export function nextPane(node: PaneNode, id: string, delta: 1 | -1): string {
  const ids = paneIds(node);
  const index = ids.indexOf(id);
  if (index === -1) return ids[0];
  return ids[(index + delta + ids.length) % ids.length] ?? ids[0];
}
