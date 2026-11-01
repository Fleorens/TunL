# T64c — Terminal en volets : fermeture, reconnexion par volet, barre d'état

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T64b |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Terminal en volets » ; `docs/04-ecrans.md` § 1 (TabBar, StatusBar), § 5 ; `tasks/T64-volets-modele.md` § « Le modèle retenu » |
| **Livrable** | `src/features/sessions/store.ts` (ou un module `pane-actions.ts` qu'il appelle), `runs.ts`, `PaneBody.tsx`, `CloseSessionDialog.tsx`, `shell/AppLayout.tsx` (`tab.close`), `shell/TabBar.tsx` (pastille), `shell/StatusBar.tsx`, `en.json` / `fr.json` ; `src/features/sessions/panes-close.test.ts`, `e2e/panes-close.spec.ts` |

## Pourquoi

Avec T64b, on partage un onglet mais on ne referme pas un volet seul, et les boutons des cartes d'un volet (Annuler,
Reconnecter) ne visent que l'onglet. La barre d'état et la pastille de l'onglet décrivent encore la session de
l'onglet, pas le volet où l'on travaille.

## À réutiliser (ne pas réécrire)

- `removePane`, `nextPane`, `paneIds`, `findRun`, `mapRun`, `tabOfRun` (T64) ; `restartSession` ; `start`
  (`session-run.ts`).
- `requestCloseMany` / `closing` / `CloseSessionDialog` (T59) : la même confirmation, étendue aux volets.
- `tabStatus` (`session-model.ts`).

## Contrat

### Store

```ts
/** The pane being confirmed for closing, or null. */
closingPane: { tabId: string; paneId: string } | null;
/** Close one pane of a tab now (its prompts dropped, its run closed, its port removed). The tab's own pane can be
 *  closed too: the tab stays in `sessions` with its other panes. The last pane closes the whole tab. */
closePane: (tabId: string, paneId: string) => void;
/** Close one pane, after a confirmation when it is connected and confirmation is on (`closingPane`). */
requestClosePane: (tabId: string, paneId: string) => void;
confirmClosePane: () => void;
cancelClosePane: () => void;
```

- Après `closePane` : le volet quitte l'arbre (`removePane`) et, s'il n'est pas le premier, `layout.panes`. Le focus
  va au **premier volet** (ordre de lecture) de ce qui a pris sa place. Un arbre réduit au seul `tabId` : l'entrée de
  `layouts` disparaît (l'onglet redevient simple). Un arbre réduit à un autre volet : le `layout` reste (un volet).
- `reconnect(id)` accepte aussi l'id d'un volet : nouvelle tentative de **ce** volet (`restartSession` sur sa
  session, nouveau `runId`, `start`), l'onglet devient actif et le volet prend le focus.
- `requestClose(tabId)` / `requestCloseMany` : un onglet partagé compte comme connecté si **un des volets de son
  arbre** l'est ; le confirmer ferme tout l'onglet. `close(tabId)` ne change pas (T64 : tous les volets).
- Tant qu'un volet attend sa confirmation, un événement qui le fait sortir de l'état `connected` retire
  `closingPane` (même règle que `closing`, T59).

### Interface

- `Ctrl+Shift+W` : sur un onglet partagé en deux volets ou plus, `requestClosePane(onglet, volet actif)` ; sinon
  `requestClose(onglet)` comme aujourd'hui. La croix de l'onglet et « Fermer l'onglet » ferment toujours tout l'onglet.
- `PaneBody` : dans un onglet à plusieurs volets, « Annuler » (carte de connexion) et « Fermer » (carte d'erreur)
  appellent `requestClosePane` ; « Reconnecter » (carte d'erreur, bandeau de fin) appelle `reconnect(volet)`. Un
  onglet à un volet garde le comportement actuel.
- `CloseSessionDialog` : avec `closingPane`, titre `sessions.confirmClose.titlePane` et description
  `sessions.confirmClose.descriptionPane` ; « Fermer » appelle `confirmClosePane`, « Annuler » `cancelClosePane`.
- **Pastille de l'onglet** (`TabBar.tsx`) : l'état du **volet actif** (`findRun(layout.activePane)`) ; sans
  `layout`, celui de l'onglet (inchangé).
- **Barre d'état** : l'adresse, le bastion et la taille du **volet actif** ; « N sessions actives » compte les
  sessions connectées des onglets **et** des volets.

| Clé | en | fr |
|---|---|---|
| `sessions.confirmClose.titlePane` | Close this pane of {{name}}? | Fermer ce volet de {{name}} ? |
| `sessions.confirmClose.descriptionPane` | Its session is still open: closing the pane ends it. | Sa session est encore ouverte : fermer le volet la termine. |

## Pièges

- Fermer le **premier** volet ne retire pas l'onglet de `sessions` : sa `Session` reste la fiche de l'onglet (titre,
  cible, ordre, T60). Seuls son `runId` est fermé et son port retiré ; il ne figure plus dans l'arbre.
- Un onglet dont le premier volet est fermé reste partagé (`layouts[tabId]` existe) même avec un seul volet.
  `close(tabId)` ferme alors les sessions des volets **de son arbre** : le `runId` de l'onglet n'est refermé que s'il
  y figure encore (pas de second `sessionClose` pour une session déjà fermée).
- `store.ts` reste sous 400 lignes : la logique des volets peut aller dans `pane-actions.ts`, appelé par le store.
- Sélecteurs de `TabBar` et `StatusBar` : `sessions`, `layouts` et `activeId` bruts, dérivés avec `useMemo`.

## Tests du contrat

### `src/features/sessions/panes-close.test.ts`

```ts
// T64c: a pane closes alone (the tab's own pane too), the last pane closes the tab, a connected pane asks first,
// and a pane reconnects alone.
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import { useSettings } from "@/features/settings/store";
import { ipc } from "@/lib/ipc";
import { MOCK_SETTINGS } from "@/lib/mock/data";
import { paneIds } from "./pane-model";
import { findRun } from "./runs";
import { getSessionPort } from "./session-ports";
import { useSessions } from "./store";
import { tabIds } from "./tabs";

const quick = { type: "quick", host: "10.0.0.1", port: 22, username: null } as const;
const handlers = new Map<string, (event: SessionEvent) => void>();
let closed: string[] = [];

beforeEach(() => {
  handlers.clear();
  closed = [];
  vi.spyOn(ipc, "sshOpen").mockImplementation((sessionId, _target, _size, callbacks) => {
    handlers.set(sessionId, callbacks.onEvent);
    return Promise.resolve();
  });
  vi.spyOn(ipc, "sessionClose").mockImplementation((sessionId) => {
    closed.push(sessionId);
    return Promise.resolve();
  });
  useSettings.setState({
    settings: { ...MOCK_SETTINGS, ui: { ...MOCK_SETTINGS.ui, confirmCloseActiveSession: true } },
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({
    sessions: [],
    activeId: null,
    closing: null,
    closingPane: null,
    layouts: {},
  });
});

function openSplit(): { tab: string; pane: string } {
  const tab = useSessions.getState().open(quick, "quick");
  const pane = useSessions.getState().splitPane(tab, "right");
  if (!pane) throw new Error("the split was refused");
  return { tab, pane };
}

describe("closing panes", () => {
  test("a pane closes alone and the focus goes to the one left", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);

    expect(closed).toEqual([pane]);
    expect(getSessionPort(pane)).toBeNull();
    expect(useSessions.getState().layouts[tab]).toBeUndefined();
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);
  });

  test("the tab's own pane closes too, and the tab stays with the other one", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, tab);

    expect(closed).toEqual([tab]);
    expect(getSessionPort(tab)).toBeNull();
    const layout = useSessions.getState().layouts[tab];
    expect(paneIds(layout.tree)).toEqual([pane]);
    expect(layout.activePane).toBe(pane);
    expect(tabIds(useSessions.getState().sessions, false)).toEqual([tab]);

    useSessions.getState().close(tab);
    expect(closed).toEqual([tab, pane]);
    expect(useSessions.getState().sessions).toEqual([]);
  });

  test("the last pane closes the tab", () => {
    const { tab, pane } = openSplit();
    useSessions.getState().closePane(tab, pane);
    useSessions.getState().closePane(tab, tab);
    expect(useSessions.getState().sessions).toEqual([]);
    expect(closed).toEqual([pane, tab]);
  });

  test("a connected pane asks first; one that disconnects meanwhile drops the question", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, pane);
    expect(useSessions.getState().closingPane).toEqual({ tabId: tab, paneId: pane });
    expect(closed).toEqual([]);
    useSessions.getState().cancelClosePane();
    expect(useSessions.getState().closingPane).toBeNull();

    useSessions.getState().requestClosePane(tab, pane);
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    expect(useSessions.getState().closingPane).toBeNull();

    handlers.get(tab)?.({ type: "connected" });
    useSessions.getState().requestClosePane(tab, tab);
    useSessions.getState().confirmClosePane();
    expect(closed).toEqual([tab]);
  });

  test("a split tab is connected when one of its panes is", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "connected" });
    useSessions.getState().requestClose(tab);
    expect(useSessions.getState().closing).toEqual([tab]);
    useSessions.getState().confirmClose();
    expect(closed).toHaveLength(2);
    expect(closed).toEqual(expect.arrayContaining([tab, pane]));
  });
});

describe("reconnecting a pane", () => {
  test("a new attempt of that pane only, focused", () => {
    const { tab, pane } = openSplit();
    handlers.get(pane)?.({ type: "closed", reason: "remoteClosed", exitStatus: 0 });
    useSessions.getState().focusPane(tab, tab);

    useSessions.getState().reconnect(pane);
    const { sessions, layouts } = useSessions.getState();
    const again = findRun(sessions, layouts, pane);
    expect(again?.status).toBe("connecting");
    expect(again?.runId).not.toBe(pane);
    expect(findRun(sessions, layouts, tab)?.runId).toBe(tab);
    expect(layouts[tab].activePane).toBe(pane);
    expect([...handlers.keys()]).toEqual([tab, pane, again?.runId]);
  });
});
```

### `e2e/panes-close.spec.ts`

```ts
// T64c: Ctrl+Shift+W closes the focused pane, then the tab; a pane that ends reconnects alone; the tab's dot and
// the status bar follow the focused pane.
import { expect, type Locator, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openNas(page: Page): Promise<Locator> {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");
  return tab;
}

function pane(tab: Locator, index: number, count: number): Locator {
  return tab.getByRole("group", { name: `Pane ${index} of ${count}` });
}

async function run(page: Page, command: string) {
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

function dot(page: Page, name: string): Locator {
  return page.getByRole("tab", { selected: true }).getByRole("img", { name });
}

test("Ctrl+Shift+W closes the focused pane, then the tab with its last pane", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await page.keyboard.press("Control+Shift+W");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Close this pane of nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(tab.getByRole("group", { name: /^Pane/ })).toHaveCount(0);
  await expect(tab.locator(".xterm-rows")).toHaveCount(1);
  await expect(page.getByRole("tab")).toHaveCount(1);

  await page.keyboard.press("Control+Shift+W");
  await expect(confirm).toContainText("Close nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("closing the first pane keeps the tab with the other one", async ({ page }) => {
  const tab = await openNas(page);
  await run(page, "echo first");
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");
  await run(page, "echo second");
  await page.keyboard.press("Control+Alt+ArrowLeft");
  await page.keyboard.press("Control+Shift+W");
  await page.getByRole("alertdialog").getByRole("button", { name: "Close", exact: true }).click();

  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(tab.locator(".xterm-rows")).toHaveCount(1);
  await expect(tab.locator(".xterm-rows")).toContainText("echo second");
  await expect(tab.locator(".xterm-rows")).not.toContainText("echo first");
  await expect(dot(page, "Online")).toBeVisible();
});

test("a pane that ends reconnects alone; the dot and the status bar follow it", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");
  await expect(page.getByRole("contentinfo")).toContainText("2 active sessions");

  await run(page, "exit");
  await expect(pane(tab, 2, 2)).toContainText("Session ended");
  await expect(dot(page, "Offline")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("1 active session");
  await expect(pane(tab, 1, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await pane(tab, 2, 2).getByRole("button", { name: "Reconnect" }).click();
  await expect(pane(tab, 2, 2).getByText("Session ended")).toHaveCount(0);
  await expect(dot(page, "Online")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("2 active sessions");
});

test("closing a split tab from its menu asks once, for all its panes", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await page.getByRole("tab", { name: /nas/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Close tab" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Close nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).not.toContainText("active session");
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T64c`.
2. Le store (`closePane`, `requestClosePane`, `closingPane`, `reconnect` d'un volet, connecté si un volet l'est) :
   `npx vitest run src/features/sessions`.
3. `PaneBody.tsx`, `CloseSessionDialog.tsx`, `AppLayout.tsx` (`tab.close`), textes :
   `npx playwright test e2e/panes-close.spec.ts e2e/panes.spec.ts`.
4. Pastille et barre d'état : `npx playwright test e2e/panes-close.spec.ts e2e/shell.spec.ts e2e/tabs*.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, ligne « Split terminal panes » dans le tableau du `README.md`,
   commit `feat: close or reconnect one pane, status bar and tab dot follow the focused pane (T64c)`.

## Critères d'acceptation

- [ ] `npm run review` passe, et `node scripts/contract-tests.mjs T64c --check` affiche `OK` partout.
- [ ] `wc -l src/features/sessions/store.ts` : 400 lignes au plus.
- [ ] Aucune nouvelle exception `project-rules: allow`.
- [ ] Le bandeau « Session terminée » d'un volet tient dans la largeur du volet, bouton compris, même pour un volet
  étroit (à l'écran).

## À regarder par Florian

`npm run tauri dev` : trois volets sur un serveur, `exit` dans celui du milieu : seul ce volet affiche « Session
terminée » ; « Reconnecter » le relance sans toucher aux deux autres. `Ctrl+Shift+W` trois fois ferme les volets un à
un, puis l'onglet. Côté serveur (`ss -tn`), chaque fermeture de volet coupe une connexion.
