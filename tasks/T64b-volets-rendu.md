# T64b — Terminal en volets : rendu, redimensionnement, focus, raccourcis

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T64 |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Terminal en volets » ; `docs/04-ecrans.md` § 1 (TabBar), § 5 (onglet terminal) ; `docs/03-design.md` (tokens, focus) ; `tasks/T64-volets-modele.md` § « Le modèle retenu », § « Contrat » |
| **Livrable** | `src/features/sessions/pane-hosts.ts` (nouveau), `src/features/sessions/PaneBody.tsx` (nouveau, extrait de `SessionView.tsx`), `src/features/sessions/PaneLayoutView.tsx` (nouveau), `SessionView.tsx`, `shell/shortcuts.ts`, `shell/AppLayout.tsx` (gestionnaires), le menu d'onglet de T59, `en.json` / `fr.json` ; `src/features/sessions/pane-hosts.test.ts`, `e2e/panes.spec.ts` |

## Pourquoi

T64 a posé les volets dans le store. Il faut les voir : côte à côte ou empilés, redimensionnables, avec le clavier qui
va au volet qui a le focus.

## À réutiliser (ne pas réécrire)

- `useSessions` : `layouts`, `splitPane`, `focusPane`, `focusNextPane` ; `paneIds`, `findRun` (T64).
- `ResizablePanelGroup`, `ResizablePanel`, `ResizableHandle` (`src/components/ui/resizable.tsx`), déjà utilisés par
  `AppLayout.tsx`.
- `TerminalView` tel quel : `active` y veut dire « a le focus » (ajustement de taille et focus du terminal) ; un
  volet visible sans focus s'ajuste seul (son `ResizeObserver`).
- `useGlobalShortcuts`, `SHORTCUTS`, `shortcutRows` (le dialogue F1 liste tout `SHORTCUTS`).

## Contrat

### Les terminaux ne se remontent jamais

Quand l'arbre change (un partage, plus tard une fermeture), React démonterait et remonterait les terminaux dont la
place change : xterm serait recréé, et le contenu perdu (le port vide son tampon après l'avoir rejoué). D'où :

```ts
/** The element a pane's body lives in, created once per pane id and kept until dropped: moving it from one slot
 *  to another keeps its terminal alive. */
export function paneHost(id: string): HTMLDivElement;
/** Forget a pane's element (its pane is gone). */
export function dropPaneHost(id: string): void;
```

- `paneHost` crée un `div` (`h-full w-full`, `data-pane-host`) à la première demande, puis rend toujours le même.
- Dans `SessionView`, pour un onglet **SSH** (avec ou sans `layout` : un onglet sans `layout` est l'arbre
  `{ type: "pane", id: tabId }`) :
  - le **corps** de chaque volet est rendu par un portail, dans une liste plate et stable :
    `paneIds(tree).map((id) => createPortal(<PaneBody key={id} … />, paneHost(id)))` ;
  - la **mise en page** (`PaneLayoutView`) ne rend que des emplacements ; l'emplacement d'un volet, à son montage,
    déplace `paneHost(id)` chez lui (`appendChild`), et ne le supprime jamais au démontage.
  - Un volet qui disparaît de l'arbre : `dropPaneHost(id)` (effet de `SessionView`).
- Un onglet SFTP ou RDP garde son rendu actuel, sans volet.

### `PaneBody.tsx`

Le contenu actuel de `SessionView` pour **une** `Session` (terminal, carte de connexion, carte d'erreur, bandeau de
fin), sorti tel quel dans un composant `PaneBody({ session, focused, visible })` : `focused` est passé en `active`
à `TerminalView`. Les boutons de ses cartes (Annuler, Reconnecter, Fermer) visent `session.id` comme aujourd'hui :
pour un volet autre que le premier, ils ne prennent effet qu'avec T64c (normal à ce stade).

### `PaneLayoutView.tsx`

- Un partage `right` : `ResizablePanelGroup orientation="horizontal"` ; `down` : `orientation="vertical"` ; deux
  `ResizablePanel defaultSize="50%" minSize="15%"` séparés par un `ResizableHandle`.
- Un volet : un `div` `role="group"`, `aria-label={t("panes.label", { index, count })}` (« Volet 2 sur 3 », dans
  l'ordre de lecture), `data-active="true"` ou `"false"`. Avec au moins deux volets, celui qui a le focus porte un
  liseré (`ring-1 ring-inset ring-ring`), les autres aucun. Un arbre d'**un seul** volet rend son emplacement sans
  rôle, sans libellé ni liseré (un onglet non partagé ne change pas pour un lecteur d'écran).
- Un `pointerdown` ou un `focusin` dans un volet appelle `focusPane(tabId, paneId)`.

### Raccourcis et menu d'onglet

| Id | Touches | en | fr |
|---|---|---|---|
| `pane.splitRight` | `Ctrl+Shift+D` | Split right | Partager à droite |
| `pane.splitDown` | `Ctrl+Shift+S` | Split down | Partager en bas |
| `pane.next` | `Ctrl+Alt+→`, `Ctrl+Alt+↓` | Next pane | Volet suivant |
| `pane.previous` | `Ctrl+Alt+←`, `Ctrl+Alt+↑` | Previous pane | Volet précédent |

- Libellés dans `shortcuts.labels.<id>` ; affichage `["Ctrl", "⇧", "D"]`, `["Ctrl", "⇧", "S"]`,
  `["Ctrl", "Alt", "→"]`, `["Ctrl", "Alt", "←"]`. Ils marchent aussi depuis le terminal.
- Partager agit sur l'onglet actif s'il est SSH (sinon rien) ; suivant / précédent appellent `focusNextPane`.
- Le menu d'onglet (T59), pour un onglet SSH seulement : « Partager à droite » et « Partager en bas »
  (`tabMenu.splitRight`, `tabMenu.splitDown`), après « Dupliquer ».

| Clé | en | fr |
|---|---|---|
| `panes.label` | Pane {{index}} of {{count}} | Volet {{index}} sur {{count}} |
| `tabMenu.splitRight` / `splitDown` | Split right / Split down | Partager à droite / Partager en bas |

## Pièges

- `react-resizable-panels` 4 : un **nombre** est en pixels (`defaultSize={50}` = 50 px) ; les pourcentages s'écrivent
  en chaîne (`"50%"`).
- Le premier volet passe lui aussi par `paneHost` dès l'ouverture de l'onglet : sinon le premier partage remonterait
  son terminal.
- `SessionView.tsx` passe sous 300 lignes une fois `PaneBody` sorti ; `PaneLayoutView` est récursif, déclaré au
  niveau du module (piège `noNestedComponentDefinitions` d'`AGENTS.md`).
- Sélecteurs : `layouts` brut, puis `useMemo` pour l'arbre et les ids.
- `Ctrl+Alt+flèche` ne doit rien envoyer au shell : `useGlobalShortcuts` arrête la touche à la capture.

## Tests du contrat

### `src/features/sessions/pane-hosts.test.ts`

```ts
// T64b: a pane's element is created once and kept until dropped, so moving it never recreates its terminal.
import { describe, expect, test } from "vitest";
import { dropPaneHost, paneHost } from "./pane-hosts";

describe("pane hosts", () => {
  test("the same element for the same pane, a new one once dropped", () => {
    const first = paneHost("p-1");
    expect(paneHost("p-1")).toBe(first);
    expect(paneHost("p-2")).not.toBe(first);

    const slot = document.createElement("div");
    slot.appendChild(first);
    expect(paneHost("p-1").parentElement).toBe(slot);

    dropPaneHost("p-1");
    expect(paneHost("p-1")).not.toBe(first);
    dropPaneHost("p-1");
    dropPaneHost("p-2");
  });
});
```

### `e2e/panes.spec.ts`

```ts
// T64b: a terminal tab splits into panes side by side or stacked; keys go to the focused pane, a pane keeps what it
// showed when the layout around it changes, and the handle between two panes resizes them.
import { expectSaneUi } from "./support/sanity.ts";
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

function screen(tab: Locator, index: number, count: number): Locator {
  return pane(tab, index, count).locator(".xterm-rows");
}

async function run(page: Page, command: string) {
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

test("Ctrl+Shift+D and Ctrl+Shift+S split the tab, each pane its own shell", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 2)).toContainText("Welcome to nas");
  await expect(pane(tab, 2, 2)).toHaveAttribute("data-active", "true");

  await page.keyboard.press("Control+Shift+S");
  await expect(screen(tab, 3, 3)).toContainText("Welcome to nas");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(tab.getByRole("separator")).toHaveCount(2);

  const one = await pane(tab, 1, 3).boundingBox();
  const two = await pane(tab, 2, 3).boundingBox();
  const three = await pane(tab, 3, 3).boundingBox();
  if (!one || !two || !three) throw new Error("a pane is not laid out");
  expect(two.x).toBeGreaterThan(one.x);
  expect(three.y).toBeGreaterThan(two.y);
  await expectSaneUi(page);
});

test("keys go to the focused pane; Ctrl+Alt+arrows and a click move the focus", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");

  await run(page, "echo on-the-right");
  await expect(screen(tab, 2, 2)).toContainText("echo on-the-right");
  await expect(screen(tab, 1, 2)).not.toContainText("on-the-right");

  await page.keyboard.press("Control+Alt+ArrowLeft");
  await expect(pane(tab, 1, 2)).toHaveAttribute("data-active", "true");
  await run(page, "echo on-the-left");
  await expect(screen(tab, 1, 2)).toContainText("echo on-the-left");
  await expect(screen(tab, 2, 2)).not.toContainText("on-the-left");

  // xterm sets `pointer-events: none` on its rows: the click lands on the pane's screen, under them.
  await screen(tab, 2, 2).click({ force: true });
  await expect(pane(tab, 2, 2)).toHaveAttribute("data-active", "true");
  await expect(pane(tab, 1, 2)).toHaveAttribute("data-active", "false");
});

test("a pane keeps what it showed when the layout around it changes", async ({ page }) => {
  const tab = await openNas(page);
  await run(page, "echo kept");
  await expect(tab.locator(".xterm-rows")).toContainText("echo kept");

  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 2)).toContainText("echo kept");

  await page.keyboard.press("Control+Alt+ArrowLeft");
  await page.keyboard.press("Control+Shift+S");
  await expect(screen(tab, 2, 3)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 3)).toContainText("echo kept");
});

test("the handle between two panes resizes them", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  const before = await pane(tab, 1, 2).boundingBox();
  const handle = await tab.getByRole("separator").boundingBox();
  if (!before || !handle) throw new Error("the panes are not laid out");

  const y = handle.y + handle.height / 2;
  await page.mouse.move(handle.x + handle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 120, y, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await pane(tab, 1, 2).boundingBox())?.width ?? 0)
    .toBeGreaterThan(before.width + 80);
});

test("F1 and the tab menu offer the splits", async ({ page }) => {
  await openNas(page);
  await page.keyboard.press("F1");
  const help = page.getByRole("dialog");
  for (const label of ["Split right", "Split down", "Next pane", "Previous pane"]) {
    await expect(help.getByText(label, { exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: /nas/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Split down" }).click();
  await expect(page.getByRole("group", { name: "Pane 2 of 2" })).toBeVisible();
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T64b`.
2. `pane-hosts.ts` : `npx vitest run src/features/sessions/pane-hosts.test.ts`.
3. `PaneBody.tsx` sorti de `SessionView.tsx` **sans rien changer d'autre**, puis
   `npx playwright test e2e/shell.spec.ts e2e/prompts.spec.ts e2e/rdp.spec.ts e2e/sftp.spec.ts` : tout reste vert.
4. `PaneLayoutView.tsx`, portails, raccourcis, menu d'onglet, textes : `npx playwright test e2e/panes.spec.ts
   e2e/tabs*.spec.ts e2e/palette.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, commit `feat: show split panes side by side or stacked, with
   handles, focus and shortcuts (T64b)`.

## Critères d'acceptation

- [ ] `npm run review` passe, et `node scripts/contract-tests.mjs T64b --check` affiche `OK` partout.
- [x] `wc -l src/features/sessions/SessionView.tsx` : 300 lignes au plus.
- [x] Aucune nouvelle exception `project-rules: allow`.
- [ ] Le liseré du volet actif est fin et ne décale pas le texte du terminal ; aucun liseré avec un seul volet (à
  l'écran).
- [ ] La poignée entre deux volets se voit sans gêner (même rendu que celle de la barre latérale), en thème sombre et
  clair (à l'écran).

## À regarder par Florian

`npm run tauri dev` : un onglet SSH, `Ctrl+Shift+D` puis `Ctrl+Shift+S` ; lance `htop` dans un volet et redimensionne
la poignée : `htop` se redessine à la nouvelle taille ; les autres volets restent à leur place.
