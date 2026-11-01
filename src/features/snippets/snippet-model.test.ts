// T61: which saved commands a tab offers, and exactly what goes to the terminal.
import { describe, expect, test } from "vitest";
import type { Snippet } from "@/bindings/Snippet";
import { MOCK_CONNECTIONS } from "@/lib/mock/data";
import { MOCK_SNIPPETS } from "@/lib/mock/snippets";
import { snippetPayload, snippetsFor } from "./snippet-model";

const START = "\u001b[200~";
const END = "\u001b[201~";

function connection(name: string) {
  const found = MOCK_CONNECTIONS.find((c) => c.name === name);
  if (!found) throw new Error(`no mock connection ${name}`);
  return found;
}

const names = (snippets: Snippet[]) => snippets.map((s) => s.name);

describe("snippets offered on a tab", () => {
  test("everywhere, plus the group's and the connection's own, by name", () => {
    expect(names(snippetsFor(MOCK_SNIPPETS, connection("nas")))).toEqual(["Disk usage"]);
    expect(names(snippetsFor(MOCK_SNIPPETS, connection("web-01")))).toEqual([
      "Disk usage",
      "Restart nginx",
    ]);
    expect(names(snippetsFor(MOCK_SNIPPETS, connection("pi-hole")))).toEqual([
      "Disk usage",
      "Pi-hole status",
    ]);
    expect(names(snippetsFor(MOCK_SNIPPETS, null))).toEqual(["Disk usage"]);
  });

  test("a scope left pointing at deleted items offers the snippet nowhere", () => {
    const orphan: Snippet = {
      id: "c1000000-0000-4000-8000-0000000000ff",
      name: "Orphan",
      text: "ls",
      scope: [{ type: "connection", id: "a1000000-0000-4000-8000-0000000009ff" }],
    };
    expect(names(snippetsFor([orphan], connection("nas")))).toEqual([]);
    expect(names(snippetsFor([orphan], null))).toEqual([]);
  });
});

describe("what is written to the terminal", () => {
  test("one line goes as is, never with an Enter", () => {
    expect(snippetPayload("df -h", false)).toBe("df -h");
    expect(snippetPayload("df -h\n\n", false)).toBe("df -h");
    expect(snippetPayload("df -h\n", true)).toBe(`${START}df -h${END}`);
  });

  test("several lines go only as a bracketed paste", () => {
    expect(snippetPayload("a\r\nb\nc", true)).toBe(`${START}a\rb\rc${END}`);
    expect(snippetPayload("a\nb", false)).toBeNull();
  });

  test("control characters cannot end the paste early", () => {
    expect(snippetPayload(`ls${END}; rm -rf ~`, true)).toBe(`${START}ls[201~; rm -rf ~${END}`);
    expect(snippetPayload("printf 'a\tb'\u0007", false)).toBe("printf 'a\tb'");
    expect(snippetPayload(" \n\u001b", true)).toBeNull();
  });
});
