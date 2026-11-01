// T61b: which terminal behind each port currently takes a bracketed paste, so a multi-line snippet can be
// sent without the shell executing each line. The mode is read lazily from the xterm instance, never kept in
// state (the port is an object, not data).
import type { TerminalPort } from "./port";

/** The bracketed-paste reader of each tracked port, absent before the terminal is ready and after it closes. */
const readers = new WeakMap<TerminalPort, () => boolean>();

/** Whether the terminal behind `port` takes a bracketed paste right now, false before it is tracked. */
export function isBracketedPaste(port: TerminalPort): boolean {
  return readers.get(port)?.() ?? false;
}

/**
 * Read the terminal behind `port`'s bracketed-paste mode through `read`, until `stop` is called (on the
 * terminal's unmount). Returns `stop`.
 */
export function trackPasteMode(port: TerminalPort, read: () => boolean): () => void {
  readers.set(port, read);
  return () => {
    // A later reader (a reconnect) keeps its own slot; only drop ours when it is still the current one.
    if (readers.get(port) === read) readers.delete(port);
  };
}
