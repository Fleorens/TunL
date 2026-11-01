import type { Connection } from "@/bindings/Connection";
import type { Snippet } from "@/bindings/Snippet";
import type { SnippetScope } from "@/bindings/SnippetScope";
import { compareNames } from "@/features/connections/sections";

/** Control characters other than `\n` and `\t`, which could end a bracketed paste early (S10). */
function isControlChar(char: string): boolean {
  const code = char.charCodeAt(0);
  return (code < 0x20 && code !== 0x09 && code !== 0x0a) || (code >= 0x7f && code <= 0x9f);
}

/** The ESC that opens and closes a bracketed paste. */
const BRACKET_OPEN = "\u001b[200~";
const BRACKET_CLOSE = "\u001b[201~";

/**
 * The snippets offered on a tab: those offered everywhere, plus those scoped to its connection or to its group.
 *  A quick target (`null`) gets only the ones offered everywhere. Sorted by name (`compareNames`). A scope whose ids
 *  all point to deleted items offers the snippet nowhere.
 */
export function snippetsFor(
  snippets: readonly Snippet[],
  connection: Connection | null,
): Snippet[] {
  const offered: Snippet[] = [];
  for (const snippet of snippets) {
    // An empty scope is offered everywhere; a scoped one needs the tab's connection or group to match.
    if (snippet.scope.length === 0 || matches(snippet.scope, connection)) {
      offered.push(snippet);
    }
  }
  return offered.toSorted((a, b) => compareNames(a.name, b.name));
}

/** Whether one of `scope` points at `connection` (its id) or `connection`'s group. */
function matches(scope: readonly SnippetScope[], connection: Connection | null): boolean {
  if (!connection) return false;
  return scope.some((entry) =>
    entry.type === "connection" ? entry.id === connection.id : entry.id === connection.groupId,
  );
}

/**
 * What to write to the terminal for `text`, or `null` when nothing may be sent:
 *  - every control character except `\n` and `\t` is removed (an ESC could end the paste early), and so are trailing
 *    white space and line breaks;
 *  - `bracketed` (the shell asked for bracketed paste): `ESC[200~` + text with each line break as `\r` + `ESC[201~`;
 *  - not bracketed: the single line as is; several lines → `null` (they would run one by one);
 *  - nothing left → `null`.
 */
export function snippetPayload(text: string, bracketed: boolean): string | null {
  const cleaned = text
    .split("")
    .filter((ch) => !isControlChar(ch))
    .join("");
  const trimmed = cleaned.trimEnd();
  if (trimmed === "") return null;

  const lines = trimmed.split("\n");
  if (lines.length === 1) {
    return bracketed ? `${BRACKET_OPEN}${lines[0]}${BRACKET_CLOSE}` : lines[0];
  }
  return bracketed ? `${BRACKET_OPEN}${lines.join("\r")}${BRACKET_CLOSE}` : null;
}
