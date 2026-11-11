// T66: the session that has the keyboard is the focused pane of the active tab, or the tab itself.
import { describe, expect, test } from "vitest";
import type { TabLayout } from "./pane-model";
import { focusedRun } from "./runs";
import { newSession, type Session } from "./session-model";
import { SETTINGS_TAB } from "./tabs";

function connected(id: string): Session {
  return {
    ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }),
    status: "connected",
  };
}

const tab = connected("tab-1");
const pane = connected("pane-2");
const split: TabLayout = {
  tree: {
    type: "split",
    direction: "right",
    first: { type: "pane", id: "tab-1" },
    second: { type: "pane", id: "pane-2" },
  },
  activePane: "pane-2",
  panes: [pane],
};

describe("focusedRun", () => {
  test("a tab that is not split is its own focused session", () => {
    expect(focusedRun([tab], {}, "tab-1")).toBe(tab);
  });

  test("a split tab gives its focused pane", () => {
    expect(focusedRun([tab], { "tab-1": split }, "tab-1")).toBe(pane);
    expect(focusedRun([tab], { "tab-1": { ...split, activePane: "tab-1" } }, "tab-1")).toBe(tab);
  });

  test("the tab's own pane closed: the pane left is the focused session", () => {
    const alone: TabLayout = {
      tree: { type: "pane", id: "pane-2" },
      activePane: "pane-2",
      panes: [pane],
    };
    expect(focusedRun([{ ...tab, status: "closed" }], { "tab-1": alone }, "tab-1")).toBe(pane);
  });

  test("no active tab, the Settings tab, or an unknown id: null", () => {
    expect(focusedRun([tab], { "tab-1": split }, null)).toBeNull();
    expect(focusedRun([tab], { "tab-1": split }, SETTINGS_TAB)).toBeNull();
    expect(focusedRun([tab], { "tab-1": split }, "gone")).toBeNull();
  });
});
