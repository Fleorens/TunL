# T66 — Saved commands follow the focused pane

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T65 |
| **Read first** | `docs/10-fonctions-a-venir.md` § "Saved commands" and § "Terminal in panes"; `tasks/T64-volets-modele.md` § « Le modèle retenu » |
| **Deliverable** | `src/features/sessions/runs.ts` (`focusedRun`), `src/features/snippets/send-snippet.ts`, `src/features/terminal/TerminalMenu.tsx`, `src/features/palette/CommandPalette.tsx`; the three test files below |

## Why

Saved commands (T61b) were written before panes (T64). Three places still look a session up with
`sessions.find((x) => x.id === id)`, which only knows **tabs**. A pane other than the tab's own lives in
`layouts[tabId].panes`, so today (read in the code, global review of 2026-11-09):

- in a split tab, the right-click menu of every pane but the first has "Saved commands" **disabled**
  (`TerminalMenu` finds no session, so `connected` is false);
- `sendSnippet(paneId, …)` returns without sending anything;
- the palette sends to the tab's **own** pane, not to the focused one, and offers no command at all once the tab's
  own pane is closed (T64d) while another pane is still connected.

## Reuse (do not rewrite)

- `findRun(sessions, layouts, id)` (`src/features/sessions/runs.ts`): the session of a tab **or** of a pane.
- `TabLayout.activePane` (`pane-model.ts`): the focused pane of a split tab.
- `snippetsFor`, `snippetPayload` (`snippet-model.ts`), `getSessionPort`, `isBracketedPaste`: unchanged.

## Contract

### `runs.ts`

```ts
/**
 * The session that has the keyboard: the focused pane of the active tab when it is split
 * (`layouts[activeId].activePane`), else the tab itself. `null` when there is no active tab, when it is the
 * Settings tab, or when the id is unknown.
 */
export function focusedRun(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  activeId: string | null,
): Session | null;
```

Pure, like the rest of the file. It returns the stored object itself (never a copy), so it can be used as a zustand
selector without a new value on every render.

### Behaviour

- `sendSnippet(id, snippet)`: `id` is a tab id **or** a pane id. The session is found with `findRun`; the rest is
  unchanged (SSH and connected only, payload from `snippetPayload`, written to the port of `id`).
- `TerminalMenu`: the session behind the menu is found with `findRun`, so the "Saved commands" submenu is enabled in
  every connected pane, and the offered commands are those of that pane's connection.
- `CommandPalette`: the saved commands shown, and the pane they are sent to, are those of
  `focusedRun(sessions, layouts, activeId)`. "Open in SFTP" keeps using the active **tab** (unchanged).

## Pitfalls

- `CommandPalette.tsx` is at 368 lines and the limit is 400: replace the lookup, do not add a block. If you need
  room, move the saved-command rows to a module-level component in a new file.
- A zustand selector must return a stored value: `useSessions((s) => findRun(s.sessions, s.layouts, id))` is fine,
  a selector that builds an object or an array is not (infinite render loop, see `AGENTS.md`).
- `TerminalMenu` receives `sessionId` from `TerminalView`, and `PaneBody` passes the **pane's** id there. Do not
  change what `PaneBody` passes.
- Do not touch `store.ts`, `pane-actions.ts` or `session-ports.ts`: nothing is missing there.

## Contract tests

### `src/features/sessions/focused-run.test.ts`

```ts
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
```

### `src/features/snippets/send-snippet-panes.test.ts`

```ts
// T66: a saved command reaches the pane it was sent to, whether that pane is the tab itself or not.
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { Snippet } from "@/bindings/Snippet";
import { newSession, type Session } from "@/features/sessions/session-model";
import { registerSessionPort, removeSessionPort } from "@/features/sessions/session-ports";
import { useSessions } from "@/features/sessions/store";
import { ipc } from "@/lib/ipc";
import { sendSnippet } from "./send-snippet";

const disk: Snippet = { id: "s-1", name: "Disk usage", text: "df -h", scope: [] };

function session(id: string, status: Session["status"]): Session {
  return { ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }), status };
}

function splitTab(paneStatus: Session["status"]): void {
  useSessions.setState({
    sessions: [session("tab-1", "connected")],
    activeId: "tab-1",
    layouts: {
      "tab-1": {
        tree: {
          type: "split",
          direction: "right",
          first: { type: "pane", id: "tab-1" },
          second: { type: "pane", id: "pane-2" },
        },
        activePane: "pane-2",
        panes: [session("pane-2", paneStatus)],
      },
    },
  });
}

beforeEach(() => {
  registerSessionPort("tab-1");
  registerSessionPort("pane-2");
});

afterEach(() => {
  removeSessionPort("tab-1");
  removeSessionPort("pane-2");
  useSessions.setState({ sessions: [], activeId: null, layouts: {} });
  vi.restoreAllMocks();
});

test("a pane other than the tab's own receives the command", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("connected");
  sendSnippet("pane-2", disk);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith("pane-2", "df -h");
});

test("the tab's own pane still receives it", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("connected");
  sendSnippet("tab-1", disk);
  expect(write).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledWith("tab-1", "df -h");
});

test("a pane that is not connected receives nothing", () => {
  const write = vi.spyOn(ipc, "sshWrite").mockResolvedValue(undefined);
  splitTab("closed");
  sendSnippet("pane-2", disk);
  expect(write).not.toHaveBeenCalled();
});
```

### `e2e/snippets-panes.spec.ts`

```ts
// T66: in a split tab, a saved command goes to the pane it was asked from (its menu) or to the focused pane
// (the palette), never to another one. Mock: "Disk usage" (`df -h`) is offered everywhere.
import { expect, type Locator, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openSplitNas(page: Page): Promise<Locator> {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2)).toContainText("Welcome to nas");
  return tab;
}

function screen(tab: Locator, index: number): Locator {
  return tab.getByRole("group", { name: `Pane ${index} of 2` }).locator(".xterm-rows");
}

test("the menu of the second pane sends the command to that pane", async ({ page }) => {
  const tab = await openSplitNas(page);
  // `force`: xterm's DOM renderer makes `.xterm-rows` `pointer-events: none` (see e2e/terminal.spec.ts).
  await screen(tab, 2).click({ button: "right", force: true });
  await page.getByRole("menu").getByRole("menuitem", { name: "Saved commands" }).hover();
  await page.getByRole("menuitem", { name: "Disk usage" }).click();

  await expect(screen(tab, 2)).toContainText("df -h");
  await expect(screen(tab, 1)).not.toContainText("df -h");
});

test("the palette sends the command to the focused pane", async ({ page }) => {
  const tab = await openSplitNas(page);
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await page.getByRole("option", { name: "Send: Disk usage" }).click();

  await expect(screen(tab, 2)).toContainText("df -h");
  await expect(screen(tab, 1)).not.toContainText("df -h");
});
```

## Steps

1. The tests: `node scripts/contract-tests.mjs T66`.
2. `focusedRun` in `runs.ts`: `npx vitest run src/features/sessions/focused-run.test.ts`.
3. `sendSnippet`, then `TerminalMenu`, then `CommandPalette`: `npx vitest run src/features/snippets`, then
   `npx playwright test e2e/snippets-panes.spec.ts e2e/snippets.spec.ts e2e/panes.spec.ts`.
4. `npm run format`, `npm run review`, checkboxes, status, commit
   `fix: saved commands reach the focused pane of a split tab (T66)`.

## Acceptance criteria

- [x] `npm run review` passes, and `node scripts/contract-tests.mjs T66 --check` prints `OK` everywhere.
- [x] `grep -n "sessions.find" src/features/snippets/send-snippet.ts src/features/terminal/TerminalMenu.tsx` prints
      nothing.
- [x] `wc -l src/features/palette/CommandPalette.tsx`: 400 lines at most.
- [x] No new `project-rules: allow` exception.

## For Florian to look at

In the real app: split an SSH tab (`Ctrl+Shift+D`), right-click in the right pane › Saved commands › one command: it
is typed in the right pane, not in the left one.
