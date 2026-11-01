// T64: a tab's panes are a tree of splits; every change builds a new tree and leaves the old one as it was.
import { describe, expect, test } from "vitest";
import { MAX_PANES, nextPane, type PaneNode, paneIds, removePane, splitPane } from "./pane-model";

const leaf = (id: string): PaneNode => ({ type: "pane", id });
const one = leaf("a");

describe("pane tree", () => {
  test("a split puts the new pane after the one it splits", () => {
    const right = splitPane(one, "a", "right", "b");
    expect(right).toEqual({
      type: "split",
      direction: "right",
      first: leaf("a"),
      second: leaf("b"),
    });

    const down = splitPane(right, "a", "down", "c");
    expect(down).toEqual({
      type: "split",
      direction: "right",
      first: { type: "split", direction: "down", first: leaf("a"), second: leaf("c") },
      second: leaf("b"),
    });
    expect(paneIds(down)).toEqual(["a", "c", "b"]);
    expect(paneIds(right)).toEqual(["a", "b"]);
    expect(one).toEqual(leaf("a"));
    expect(splitPane(right, "zz", "down", "c")).toBe(right);
  });

  test("removing a pane gives its place to its sibling", () => {
    const tree = splitPane(splitPane(one, "a", "right", "b"), "a", "down", "c");
    expect(removePane(tree, "c")).toEqual({
      type: "split",
      direction: "right",
      first: leaf("a"),
      second: leaf("b"),
    });
    expect(removePane(tree, "b")).toEqual({
      type: "split",
      direction: "down",
      first: leaf("a"),
      second: leaf("c"),
    });
    expect(removePane(one, "a")).toBeNull();
    expect(removePane(tree, "zz")).toBe(tree);
    expect(paneIds(tree)).toEqual(["a", "c", "b"]);
  });

  test("the next pane follows the reading order and wraps", () => {
    const tree = splitPane(splitPane(one, "a", "right", "b"), "a", "down", "c");
    expect(nextPane(tree, "a", 1)).toBe("c");
    expect(nextPane(tree, "b", 1)).toBe("a");
    expect(nextPane(tree, "a", -1)).toBe("b");
    expect(nextPane(tree, "zz", 1)).toBe("a");
    expect(nextPane(one, "a", 1)).toBe("a");
    expect(MAX_PANES).toBe(4);
  });
});
