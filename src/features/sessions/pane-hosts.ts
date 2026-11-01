// A pane's body lives in one DOM element, created once per pane id and kept until the pane is dropped.
// Moving that element from one layout slot to another (a split, a resize) keeps the terminal inside it alive.
// The element is owned by this module, never by React, so a portal can render into it wherever it goes.
const hosts = new Map<string, HTMLDivElement>();

/** The element a pane's body lives in, created once per pane id and kept until dropped. */
export function paneHost(id: string): HTMLDivElement {
  let host = hosts.get(id);
  if (!host) {
    host = document.createElement("div");
    host.className = "h-full w-full";
    host.setAttribute("data-pane-host", "");
    hosts.set(id, host);
  }
  return host;
}

/** Forget a pane's element (its pane is gone). */
export function dropPaneHost(id: string): void {
  hosts.delete(id);
}
