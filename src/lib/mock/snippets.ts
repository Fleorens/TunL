// Mock handlers for the saved commands (T61): keep them in memory, replaced (never mutated) on every mutation.
import type { AppError } from "@/bindings/AppError";
import type { Snippet } from "@/bindings/Snippet";
import type { SnippetInput } from "@/bindings/SnippetInput";
import type { SnippetScope } from "@/bindings/SnippetScope";
import type { Handler, MockState } from "./data";
import { arg } from "./data";

function validation(message: string): AppError {
  return { kind: "validation", message, detail: null };
}

function notFound(what: string): AppError {
  return { kind: "notFound", message: `${what} not found`, detail: null };
}

/** The three demo commands, in the order the store keeps them (T61). */
export const MOCK_SNIPPETS: readonly Snippet[] = [
  {
    id: "c1000000-0000-4000-8000-000000000001",
    name: "Disk usage",
    text: "df -h",
    scope: [],
  },
  {
    id: "c1000000-0000-4000-8000-000000000002",
    name: "Restart nginx",
    text: "sudo systemctl restart nginx\nsystemctl status nginx --no-pager",
    scope: [{ type: "group", id: "a1000000-0000-4000-8000-000000000001" }],
  },
  {
    id: "c1000000-0000-4000-8000-000000000003",
    name: "Pi-hole status",
    text: "pihole status\npihole -c -e",
    scope: [{ type: "connection", id: "a1000000-0000-4000-8000-000000000107" }],
  },
];

/** Trim, and reject a blank name — the one check the editor does not have to cover. */
function trimmedName(name: string): string {
  const value = name.trim();
  if (value === "") throw validation("name: must not be empty");
  return value;
}

/** `\r\n` and lone `\r` as `\n`, trailing white space and line breaks removed — the backend normalizes the same way. */
function normalizeText(text: string): string {
  return text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trimEnd();
}

/** Reject a blank text after normalization, and an id that no connection or group owns. */
function validatedInput(input: SnippetInput, state: MockState): SnippetInput {
  const text = normalizeText(input.text);
  if (text === "") throw validation("text: must not be empty");

  const connectionIds = state.connections.map((connection) => connection.id);
  const groupIds = state.groups.map((group) => group.id);
  for (const entry of input.scope) {
    const known =
      entry.type === "connection" ? connectionIds.includes(entry.id) : groupIds.includes(entry.id);
    if (!known) throw validation("scope: references something that does not exist");
  }

  return { name: trimmedName(input.name), text, scope: dedupe(input.scope) };
}

/** Drop repeated entries, keeping the first of each (the backend keeps the order). */
function dedupe(scope: readonly SnippetScope[]): SnippetScope[] {
  const seen = new Set<string>();
  const unique: SnippetScope[] = [];
  for (const entry of scope) {
    const key = `${entry.type}:${entry.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(entry);
    }
  }
  return unique;
}

function withSnippet(state: MockState, snippet: Snippet): { state: MockState; result: Snippet } {
  return { state: { ...state, snippets: [...state.snippets, snippet] }, result: snippet };
}

function replaceSnippet(
  state: MockState,
  index: number,
  snippet: Snippet,
): { state: MockState; result: Snippet } {
  const snippets = state.snippets.slice();
  snippets[index] = snippet;
  return { state: { ...state, snippets }, result: snippet };
}

function slot(state: MockState, id: string): number {
  const index = state.snippets.findIndex((snippet) => snippet.id === id);
  if (index === -1) throw notFound("snippet");
  return index;
}

export const snippetHandlers: Record<string, Handler<Record<string, unknown>>> = {
  snippets_list(state: MockState) {
    return { state, result: state.snippets };
  },

  snippet_create(_state, args) {
    const { input } = arg<{ input: SnippetInput }>(args);
    const validated = validatedInput(input, _state);
    const snippet: Snippet = {
      id: crypto.randomUUID(),
      name: validated.name,
      text: validated.text,
      scope: validated.scope,
    };
    return withSnippet(_state, snippet);
  },

  snippet_update(_state, args) {
    const { id, input } = arg<{ id: string; input: SnippetInput }>(args);
    const index = slot(_state, id);
    const validated = validatedInput(input, _state);
    const updated: Snippet = {
      id,
      name: validated.name,
      text: validated.text,
      scope: validated.scope,
    };
    return replaceSnippet(_state, index, updated);
  },

  snippet_delete(_state, args) {
    const { id } = arg<{ id: string }>(args);
    slot(_state, id);
    return {
      state: {
        ..._state,
        snippets: _state.snippets.filter((snippet) => snippet.id !== id),
      },
      result: null,
    };
  },
};
