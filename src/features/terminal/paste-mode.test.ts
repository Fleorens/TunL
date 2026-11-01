// T61b: the bracketed paste mode is read from the terminal behind each port, false for an unknown port.
import { describe, expect, test } from "vitest";
import { isBracketedPaste, trackPasteMode } from "./paste-mode";
import { createTerminalPort } from "./port";

const sender = { write: () => {}, resize: () => {} };

describe("paste mode", () => {
  test("each port answers from its own terminal, until it stops tracking", () => {
    const a = createTerminalPort(sender).port;
    const b = createTerminalPort(sender).port;
    let modeA = false;
    const stop = trackPasteMode(a, () => modeA);
    trackPasteMode(b, () => true);

    expect(isBracketedPaste(a)).toBe(false);
    modeA = true;
    expect(isBracketedPaste(a)).toBe(true);
    expect(isBracketedPaste(b)).toBe(true);

    stop();
    expect(isBracketedPaste(a)).toBe(false);
    expect(isBracketedPaste(createTerminalPort(sender).port)).toBe(false);
  });
});
