// Mock of the window the TunL title bar controls (T35, T69b): the maximize state it follows, the command that
// drops (or keeps) the decorations, and the close the app poses (or the destroy it forces).
//
// The window is never maximized by default; `window_toggle_maximize` inverts the state and tells every
// subscriber of `onWindowMaximized` (events.ts), like the real resize event. `window_apply_title_bar` just
// reports the chosen mode; `window_minimize` does nothing. `window_close` asks every close handler (T69b) and
// only closes when none keeps it open; `window_destroy` closes without asking. Reset by `resetMockWindow()`.
import type { TitleBarMode } from "@/bindings/TitleBarMode";
import type { WindowChrome } from "@/bindings/WindowChrome";
import type { Handler } from "./data";
import { arg } from "./data";

type MaximizedSubscriber = (maximized: boolean) => void;

/** A close handler: `true` lets the window close, `false` keeps it open. */
type CloseSubscriber = () => boolean;

const subscribers = new Set<MaximizedSubscriber>();
const closeSubscribers = new Set<CloseSubscriber>();
let maximized = false;

/** Register `handler` for every maximize/restore, and return its unsubscribe. */
export function subscribeMockWindowMaximized(handler: MaximizedSubscriber): () => void {
  subscribers.add(handler);
  return () => {
    subscribers.delete(handler);
  };
}

/** Register `handler` for every close the window poses, and return its unsubscribe. */
export function subscribeMockCloseRequested(handler: CloseSubscriber): () => void {
  closeSubscribers.add(handler);
  return () => {
    closeSubscribers.delete(handler);
  };
}

function notifyMaximized(): void {
  for (const handler of subscribers) handler(maximized);
}

/** True when every close handler lets the window go; one `false` keeps it open. */
function mayClose(): boolean {
  for (const handler of closeSubscribers) {
    if (!handler()) return false;
  }
  return true;
}

/** A closed window: the e2e scenarios read this flag. An open window carries no flag at all. */
function setClosed(closed: boolean): void {
  if (closed) {
    document.documentElement.dataset.windowClosed = "true";
  } else {
    delete document.documentElement.dataset.windowClosed;
  }
}

/** The window chrome the top bar reads: the chosen mode, never forced (the mock keeps its decorations). */
function chrome(mode: TitleBarMode): WindowChrome {
  return { mode, forced: false };
}

export const windowHandlers: Record<string, Handler<Record<string, unknown>>> = {
  window_apply_title_bar(state, args) {
    const { mode } = arg<{ mode: TitleBarMode }>(args);
    return { state, result: chrome(mode) };
  },

  window_toggle_maximize(state) {
    maximized = !maximized;
    notifyMaximized();
    return { state, result: null };
  },

  window_minimize(state) {
    return { state, result: null };
  },

  window_close(state) {
    // A handler that keeps the window open (T69b) leaves it as-is; otherwise the window closes.
    setClosed(mayClose());
    return { state, result: null };
  },

  window_destroy(state) {
    // The deliberate quit: close without asking the handlers.
    setClosed(true);
    return { state, result: null };
  },
};

/** Clear subscribers, the maximize state and the closed flag, for `resetMockBackend()`. */
export function resetMockWindow(): void {
  maximized = false;
  subscribers.clear();
  closeSubscribers.clear();
  setClosed(false);
}
