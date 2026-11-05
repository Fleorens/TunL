# T64d — Terminal en volets : fermeture et reconnexion à l'écran, barre d'état

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T64c |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Terminal en volets » ; `docs/04-ecrans.md` § 1 (TabBar, StatusBar), § 5 ; `tasks/T64c-volets-fermeture.md` § « Contrat » |
| **Livrable** | `src/features/sessions/PaneBody.tsx`, `CloseSessionDialog.tsx`, `shell/AppLayout.tsx` (`tab.close`), `shell/TabBar.tsx` (pastille), `shell/StatusBar.tsx`, `en.json` / `fr.json` ; `e2e/panes-close.spec.ts` |

## Pourquoi

T64c a donné au store `closePane`, `requestClosePane`, `closingPane` et `reconnect` d'un volet. À l'écran, les boutons
des cartes d'un volet (Annuler, Reconnecter) ne visent encore que l'onglet, et la barre d'état et la pastille de
l'onglet décrivent la session de l'onglet, pas le volet où l'on travaille.

## À réutiliser (ne pas réécrire)

- Le store de T64c : `closingPane`, `closePane`, `requestClosePane`, `confirmClosePane`, `cancelClosePane`,
  `reconnect(volet)`. **Ne pas le modifier** : s'il manque quelque chose, ARRÊTE et dis-le.
- `findRun` (T64), `tabStatus` (`session-model.ts`), `CloseSessionDialog` (T59).

## Contrat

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

- Sélecteurs de `TabBar` et `StatusBar` : `sessions`, `layouts` et `activeId` bruts, dérivés avec `useMemo`.

## Tests du contrat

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

1. Les tests : `node scripts/contract-tests.mjs T64d`.
2. `PaneBody.tsx`, `CloseSessionDialog.tsx`, `AppLayout.tsx` (`tab.close`), textes :
   `npx playwright test e2e/panes-close.spec.ts e2e/panes.spec.ts`.
3. Pastille et barre d'état : `npx playwright test e2e/panes-close.spec.ts e2e/shell.spec.ts e2e/tabs*.spec.ts`.
4. `npm run format`, `npm run review`, cases, statut, ligne « Split terminal panes » dans le tableau du `README.md`,
   commit `feat: close or reconnect one pane, status bar and tab dot follow the focused pane (T64d)`.

## Critères d'acceptation

- [x] `npm run review` passe, et `node scripts/contract-tests.mjs T64d --check` affiche `OK` partout.
- [x] Aucune nouvelle exception `project-rules: allow`.
- [x] Aucun changement dans `store.ts` ni `pane-actions.ts`.
- [ ] Le bandeau « Session terminée » d'un volet tient dans la largeur du volet, bouton compris, même pour un volet
  étroit (à l'écran).

## À regarder par Florian

`npm run tauri dev` : trois volets sur un serveur, `exit` dans celui du milieu : seul ce volet affiche « Session
terminée » ; « Reconnecter » le relance sans toucher aux deux autres. `Ctrl+Shift+W` trois fois ferme les volets un à
un, puis l'onglet. Côté serveur (`ss -tn`), chaque fermeture de volet coupe une connexion.
