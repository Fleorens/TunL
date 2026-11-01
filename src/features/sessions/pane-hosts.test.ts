// T64b: a pane's element is created once and kept until dropped, so moving it never recreates its terminal.
import { describe, expect, test } from "vitest";
import { dropPaneHost, paneHost } from "./pane-hosts";

describe("pane hosts", () => {
  test("the same element for the same pane, a new one once dropped", () => {
    const first = paneHost("p-1");
    expect(paneHost("p-1")).toBe(first);
    expect(paneHost("p-2")).not.toBe(first);

    const slot = document.createElement("div");
    slot.appendChild(first);
    expect(paneHost("p-1").parentElement).toBe(slot);

    dropPaneHost("p-1");
    expect(paneHost("p-1")).not.toBe(first);
    dropPaneHost("p-1");
    dropPaneHost("p-2");
  });
});
