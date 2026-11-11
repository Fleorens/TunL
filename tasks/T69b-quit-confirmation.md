# T69b — Closing the window with sessions open asks first

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T69 |
| **Read first** | `docs/04-ecrans.md` §1 (main window) and §10 (Settings › Appearance, "confirm before closing"); `tasks/T35-barre-de-titre.md` § « Contrat » |
| **Deliverable** | `src/features/shell/quit-model.ts`, `quit-store.ts`, `QuitDialog.tsx`, `AppLayout.tsx`; `src/lib/events.ts`, `ipc.ts`, `ipc-mock.ts`, `mock/window.ts`; `src-tauri/capabilities/default.json`; `en.json` / `fr.json`; the two test files below |

## Why

Closing a connected tab asks first (`ui.confirmCloseActiveSession`, T21). Closing the **window** asks nothing: one
click on the cross, or `Alt+F4`, ends every SSH session, every RDP window, and cancels the transfers in progress
(read in the code, global review of 2026-11-09: no close handler exists, in Rust or in the frontend). T69 made that
end clean; this sheet makes it deliberate.

## Reuse (do not rewrite)

- `AlertDialog` as `CloseSessionDialog.tsx` uses it (same structure, same buttons order).
- `ui.confirmCloseActiveSession`: the **same** setting decides. No new setting.
- `runOnWindow` in `ipc.ts` and the `window_*` handlers of `src/lib/mock/window.ts` (T35).
- `onWindowMaximized` in `events.ts`: the pattern for a window listener (unsubscribe kept, mock bus).

## Contract

### `quit-model.ts`

```ts
/** What quitting now would end. */
export interface QuitBlockers {
  /** Tabs and panes still connecting or connected. */
  sessions: number;
  /** Transfers not finished: `running` or `queued`. */
  transfers: number;
}

/** Count every session of `sessions` and every pane of `layouts` whose status is `connecting` or `connected`,
 *  and every transfer whose status is `running` or `queued`. Pure. */
export function quitBlockers(
  sessions: readonly Session[],
  layouts: Readonly<Record<string, TabLayout>>,
  transfers: Readonly<Record<string, Transfer>>,
): QuitBlockers;
```

### `quit-store.ts`

```ts
interface QuitState {
  /** What the pending quit would end, while the confirmation is shown; else null. */
  pending: QuitBlockers | null;
  /** The window asks to close. `true`: let it close now. `false`: keep it open, the confirmation is shown. */
  request: () => boolean;
  /** Quit anyway: hide the confirmation, then destroy the window (`ipc.windowDestroy`). */
  confirm: () => Promise<void>;
  /** Stay: hide the confirmation. */
  cancel: () => void;
}
export const useQuit: UseBoundStore<StoreApi<QuitState>>;
```

- `request()` returns `true` when `settings?.ui.confirmCloseActiveSession` is not `true`, or when both counts are 0.
  Otherwise it stores the counts in `pending` and returns `false`. A request made while `pending` is set returns
  `false` again and refreshes the counts.
- `confirm()` failing to destroy the window shows a translated toast (`notifyError`).

### Wiring

- `events.ts`: `onCloseRequested(handler: () => boolean): () => void`. In Tauri:
  `getCurrentWindow().onCloseRequested((event) => { if (!handler()) event.preventDefault(); })`. In the mock:
  `subscribeMockCloseRequested(handler)` from `mock/window.ts`.
- `ipc.ts`: `windowDestroy: () => runOnWindow("window_destroy", (appWindow) => appWindow.destroy())`.
- `mock/window.ts`: `window_close` asks every subscriber; when none answers `false` the mock window closes.
  `window_destroy` closes it without asking. "Closed" is `document.documentElement.dataset.windowClosed = "true"`;
  `resetMockWindow()` clears the subscribers and removes the attribute.
- `src-tauri/capabilities/default.json`: add `"core:window:allow-destroy"`.
- `AppLayout.tsx`: subscribe once (`onCloseRequested(() => useQuit.getState().request())`, unsubscribed on unmount)
  and render `<QuitDialog />` beside `<CloseSessionDialog />`.

### `QuitDialog`

An `AlertDialog`, open while `pending` is set. Title `quit.title`. One line per non-zero count (`quit.sessions`,
`quit.transfers`). Buttons: `common.cancel` (calls `cancel`), then `quit.confirm` (calls `confirm`). Closing the
dialog with Escape cancels.

### Texts

| Key | en | fr |
|---|---|---|
| `quit.title` | `Quit TunL?` | `Quitter TunL ?` |
| `quit.sessions_one` | `{{count}} session is open and will be closed.` | `{{count}} session est ouverte et sera fermée.` |
| `quit.sessions_other` | `{{count}} sessions are open and will be closed.` | `{{count}} sessions sont ouvertes et seront fermées.` |
| `quit.transfers_one` | `{{count}} transfer is not finished and will be cancelled.` | `{{count}} transfert n'est pas terminé et sera annulé.` |
| `quit.transfers_other` | `{{count}} transfers are not finished and will be cancelled.` | `{{count}} transferts ne sont pas terminés et seront annulés.` |
| `quit.confirm` | `Quit` | `Quitter` |

## Pitfalls

- **Without `core:window:allow-destroy` the window can no longer be closed at all**: once a JavaScript listener
  exists, Tauri leaves the close to it, and the default path calls `destroy()` too. Add the permission first.
- The close handler must answer **synchronously** (`request()` returns a boolean): `preventDefault()` has to be
  called before the handler returns.
- `listen`-like calls live only in `events.ts`; `getCurrentWindow()` throws outside Tauri, so guard with
  `isTauri()` as the other listeners do.
- `window_destroy` is not a Rust command (like `window_close`): nothing to add to `invoke_handler()`.
- `confirm()` only destroys the window: T69's `shutdown` ends the sessions on the Rust side. Do not close the tabs
  one by one from the frontend.
- A zustand selector returns a stored value: `useQuit((s) => s.pending)`, never an object built in the selector.
- No hard-coded text: every string goes through `t(...)`, with the keys in `en.json` **and** `fr.json`.

## Contract tests

### `src/features/shell/quit.test.ts`

```ts
// T69b: what closing the window would end, and the confirmation that guards it.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { TabLayout } from "@/features/sessions/pane-model";
import { newSession, type Session } from "@/features/sessions/session-model";
import { useSessions } from "@/features/sessions/store";
import { useSettings } from "@/features/settings/store";
import { newTransfer, type Transfer } from "@/features/sftp/transfer-model";
import { useTransfers } from "@/features/sftp/transfers-store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import capabilities from "../../../src-tauri/capabilities/default.json";
import { quitBlockers } from "./quit-model";
import { useQuit } from "./quit-store";

function session(id: string, status: Session["status"]): Session {
  return { ...newSession(id, "nas", { type: "saved", connectionId: "c-1" }), status };
}

function transfer(id: string, status: Transfer["status"]): Transfer {
  return { ...newTransfer(id, "tab-1", "download", id), status };
}

function splitWith(pane: Session): Record<string, TabLayout> {
  return {
    "tab-1": {
      tree: {
        type: "split",
        direction: "right",
        first: { type: "pane", id: "tab-1" },
        second: { type: "pane", id: pane.id },
      },
      activePane: pane.id,
      panes: [pane],
    },
  };
}

function confirmSetting(on: boolean): void {
  useSettings.setState({
    settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: on } },
  });
}

describe("quitBlockers", () => {
  test("counts the tabs and panes still live, and the transfers not finished", () => {
    const sessions = [
      session("tab-1", "connected"),
      session("tab-3", "closed"),
      session("tab-4", "error"),
    ];
    const transfers = {
      a: transfer("a", "running"),
      b: transfer("b", "queued"),
      c: transfer("c", "done"),
      d: transfer("d", "failed"),
      e: transfer("e", "cancelled"),
    };
    expect(quitBlockers(sessions, splitWith(session("pane-2", "connecting")), transfers)).toEqual({
      sessions: 2,
      transfers: 2,
    });
  });

  test("nothing live: both counts are zero", () => {
    expect(quitBlockers([session("tab-1", "closed")], {}, { c: transfer("c", "done") })).toEqual({
      sessions: 0,
      transfers: 0,
    });
  });
});

describe("useQuit", () => {
  beforeEach(() => {
    confirmSetting(true);
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
    vi.spyOn(ipc, "windowDestroy").mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    useSessions.setState({ sessions: [], activeId: null, layouts: {} });
    useTransfers.setState({ transfers: {} });
    useQuit.setState({ pending: null });
  });

  test("nothing live: the window may close", () => {
    expect(useQuit.getState().request()).toBe(true);
    expect(useQuit.getState().pending).toBeNull();
  });

  test("a connected session keeps the window open and says what would end", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 1, transfers: 0 });
  });

  test("a transfer in progress is enough to ask", () => {
    useTransfers.setState({ transfers: { a: transfer("a", "running") } });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 0, transfers: 1 });
  });

  test("with the confirmation off in Settings, the window closes without asking", () => {
    confirmSetting(false);
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(true);
    expect(useQuit.getState().pending).toBeNull();
  });

  test("a second request while the confirmation is shown still keeps the window", () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().request()).toBe(false);
    expect(useQuit.getState().pending).toEqual({ sessions: 1, transfers: 0 });
  });

  test("confirm destroys the window, cancel does not", async () => {
    useSessions.setState({ sessions: [session("tab-1", "connected")] });
    useQuit.getState().request();
    useQuit.getState().cancel();
    expect(useQuit.getState().pending).toBeNull();
    expect(ipc.windowDestroy).not.toHaveBeenCalled();

    useQuit.getState().request();
    await useQuit.getState().confirm();
    expect(useQuit.getState().pending).toBeNull();
    expect(ipc.windowDestroy).toHaveBeenCalledTimes(1);
  });
});

test("the window may be destroyed from the page: without it, a close handler locks the window", () => {
  expect(capabilities.permissions).toContain("core:window:allow-destroy");
});
```

### `e2e/quit.spec.ts`

```ts
// T69b: the Close button of the TunL title bar asks before ending live sessions, and closes at once otherwise.
// In the mock, a closed window is `<html data-window-closed="true">`.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings.getByRole("navigation").getByRole("button", { name: "Appearance" }).click();
  await settings.getByRole("combobox", { name: "Title bar" }).click();
  await page.getByRole("option", { name: "TunL", exact: true }).click();
});

function closeWindow(page: Page) {
  return page
    .getByRole("banner")
    .getByRole("group", { name: "Window controls" })
    .getByRole("button", { name: "Close window" });
}

test("with nothing open, the window closes at once", async ({ page }) => {
  await closeWindow(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-window-closed", "true");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("with a session open, closing asks first; Cancel stays, Quit closes", async ({ page }) => {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");

  await closeWindow(page).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Quit TunL?");
  await expect(confirm).toContainText("1 session is open and will be closed.");
  await expectSaneUi(page);
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-window-closed", "true");
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");

  await closeWindow(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Quit", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-window-closed", "true");
});
```

## Steps

1. The tests: `node scripts/contract-tests.mjs T69b`.
2. The permission in `capabilities/default.json`, `quit-model.ts`, `quit-store.ts`, `ipc.windowDestroy` and its mock:
   `npx vitest run src/features/shell src/lib`.
3. `events.ts` (`onCloseRequested`) and `mock/window.ts`; then `QuitDialog`, the texts, and the wiring in
   `AppLayout.tsx`: `npm run typecheck`, then `npx playwright test e2e/quit.spec.ts e2e/title-bar.spec.ts`.
4. `npm run format`, `npm run review`, checkboxes, status, README ("Where it stands"), commit
   `feat: closing the window with sessions open asks first (T69b)`.

## Acceptance criteria

- [ ] `npm run review` passes, and `node scripts/contract-tests.mjs T69b --check` prints `OK` everywhere.
- [ ] `grep -rn "onCloseRequested" src --include=*.ts --include=*.tsx | grep -v "src/lib/events.ts" | grep -v test`
      shows only the import and the call in `AppLayout.tsx`.
- [ ] No new `project-rules: allow` exception.
- [ ] The dialog shows its two buttons on one line, Cancel then Quit, and reads correctly in French.

## For Florian to look at

In the real app (`npm run tauri dev`), with the system title bar **and** with the TunL one:
- an SSH tab connected, click the window's cross (and `Alt+F4`): the question appears; "Annuler" keeps everything,
  "Quitter" closes TunL and the session;
- nothing open: the window closes at once;
- « Confirmer avant de fermer un onglet connecté » switched off in Settings › Appearance: the window closes without a question.
