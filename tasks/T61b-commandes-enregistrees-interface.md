# T61b — Commandes enregistrées : palette, menu du terminal, Paramètres

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T61 |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Commandes enregistrées » ; `docs/04-ecrans.md` § 4 (palette), § 5 (terminal), § 10 (Paramètres) ; `docs/03-design.md` (tokens, listes) ; `docs/06-securite.md` S1, S10 |
| **Livrable** | `src/features/terminal/paste-mode.ts` (nouveau), `TerminalView.tsx`, `src/features/terminal/TerminalMenu.tsx` (nouveau), `src/features/snippets/send-snippet.ts` (nouveau), `src/features/snippets/SnippetDialog.tsx` (nouveau), `src/features/settings/sections/SnippetsSection.tsx` (nouveau), `SettingsView.tsx`, `CommandPalette.tsx`, `src/lib/mock/sessions.ts` (collage entre crochets), `en.json` / `fr.json` ; `src/features/terminal/paste-mode.test.ts`, `e2e/snippets.spec.ts` |

## Pourquoi

T61 a posé les commandes enregistrées et leur stockage. Il faut maintenant pouvoir les envoyer (palette, clic droit
dans le terminal) et les gérer (Paramètres).

## À réutiliser (ne pas réécrire)

- `useSnippets`, `snippetsFor`, `snippetPayload` (T61) : la logique est faite, ici on la branche.
- `getSessionPort(id)` (`session-ports.ts`) : `port.write(data)` envoie au shell de l'onglet.
- Palette : le groupe « Onglet actif » (`tabAction`, T58) montre comment n'afficher un groupe que pour l'onglet SSH
  actif et le filtrer avec `matchesSearch`.
- `ConnectionContextMenu.tsx` : `ContextMenu`, `ContextMenuSub`, `ContextMenuSubTrigger`, `ContextMenuSubContent`.
- `SettingGroup`, `SettingRow` (`SettingRow.tsx`) ; `Dialog`, `Textarea`, `RadioGroup`, `Checkbox`, `AlertDialog`
  (`src/components/ui/`) ; react-hook-form + zod comme l'éditeur de connexion.
- `writeClipboardText` et le collage de `useXterm` (`paste`), déjà utilisés par `TerminalView` pour `Ctrl+Shift+C/V`.

## Contrat

### Mode de collage du terminal (`paste-mode.ts`)

```ts
/** Remember how to read a port's bracketed paste mode (the xterm instance behind it). Returns the cleanup. */
export function trackPasteMode(port: TerminalPort, read: () => boolean): () => void;
/** Whether the shell behind `port` asked for bracketed paste (DECSET 2004). Unknown port: false. */
export function isBracketedPaste(port: TerminalPort): boolean;
```

- Une `WeakMap` du port vers la fonction de lecture. `TerminalView` appelle
  `trackPasteMode(port, () => term.modes.bracketedPasteMode)` une fois le terminal prêt, et nettoie au démontage.

### Envoi (`send-snippet.ts`)

```ts
/** Send a snippet to a connected SSH tab: `snippetPayload(text, isBracketedPaste(port))` written to its port. A
 *  `null` payload (several lines, but the shell does not take a bracketed paste) sends nothing and shows
 *  `toast.warning(t("snippets.multilineRefused"))`. A tab that is not a connected SSH tab: nothing. */
export function sendSnippet(sessionId: string, snippet: Snippet): void;
```

### Palette

- Quand l'onglet actif est un onglet **SSH connecté**, un groupe « Commandes enregistrées »
  (`palette.groups.snippets`) liste `snippetsFor(snippets, connexion de l'onglet)`, chaque ligne libellée
  `palette.sendSnippet` (« Envoyer : {{name}} »), filtrée par `matchesSearch` sur ce libellé. Il se place juste après
  « Onglet actif ». Entrée : la palette se ferme, puis `sendSnippet`.
- La connexion de l'onglet : `connectionId` de la session (une cible rapide n'en a pas → `null`).

### Menu du terminal (`TerminalMenu.tsx`)

Clic droit dans un terminal SSH : un `ContextMenu` avec, dans l'ordre,
1. « Copier » (`terminal.menu.copy`), désactivé sans sélection ;
2. « Coller » (`terminal.menu.paste`) ;
3. un séparateur, puis un sous-menu « Commandes enregistrées » (`terminal.menu.snippets`) avec les commandes de
   `snippetsFor` (libellé : le nom seul). Sans commande : une seule ligne désactivée « Aucune commande pour cette
   connexion » (`terminal.menu.noSnippets`). Le sous-menu est désactivé tant que la session n'est pas connectée.

Copier et Coller font exactement ce que font `Ctrl+Shift+C` et `Ctrl+Shift+V`. Après un choix, le focus revient au
terminal.

### Paramètres → « Commandes enregistrées » (`SnippetsSection.tsx`)

- `SETTINGS_SECTIONS` gagne `snippets`, **juste après** `terminal` (icône `SquareTerminal` de `lucide-react`) ;
  titre `settings.sections.snippets`.
- En tête, une note visible : `settings.snippets.notSecret`.
- La liste, dans l'ordre de `useSnippets` : nom, première ligne du texte (`font-mono`, tronquée), et la portée :
  « Partout » (`settings.snippets.everywhere`) ou les noms des connexions et groupes visés, séparés par des virgules
  (un id disparu est omis). Par ligne, deux boutons icône avec `aria-label` : « Modifier {{name}} »
  (`settings.snippets.edit`) et « Supprimer {{name}} » (`settings.snippets.delete`) ; supprimer demande confirmation
  (`AlertDialog`, `settings.snippets.deleteConfirm`).
- Liste vide : un texte `settings.snippets.empty`. Sous la liste, un bouton « Nouvelle commande »
  (`settings.snippets.new`, `self-start`).
- `SnippetDialog.tsx` (création et modification) : « Nom » (`Input`), « Commande » (`Textarea`, `font-mono`, 5
  lignes), « Proposée » : `RadioGroup` « Partout » / « Seulement sur… » (`settings.snippets.scopeSome`) ; avec
  « Seulement sur… », la liste des groupes puis des connexions **SSH**, chacun une `Checkbox` à son nom. Bouton
  « Enregistrer » (`common.save`) : `create` ou `update` du store ; le dialogue ne se ferme que si l'appel réussit.
  Validation zod alignée sur T61 (nom requis, 100 caractères au plus ; commande requise) avec les messages
  `validation.*` existants ; « Seulement sur… » sans aucune case cochée : `settings.snippets.scopeEmpty`.

### Mock : le shell simulé accepte un collage entre crochets

- Après sa bannière, le shell simulé écrit `ESC[?2004h` (comme bash 5.1 et suivants).
- Dans ce qu'il reçoit, `ESC[200~` et `ESC[201~` ne s'affichent pas ; entre les deux, un `\r` affiche `\r\n` et
  s'ajoute à la ligne **sans l'exécuter**. La ligne ne s'exécute qu'au `\r` reçu hors collage.

| Clé | en | fr |
|---|---|---|
| `palette.groups.snippets` | Saved commands | Commandes enregistrées |
| `palette.sendSnippet` | Send: {{name}} | Envoyer : {{name}} |
| `terminal.menu.copy` / `paste` | Copy / Paste | Copier / Coller |
| `terminal.menu.snippets` | Saved commands | Commandes enregistrées |
| `terminal.menu.noSnippets` | No command for this connection | Aucune commande pour cette connexion |
| `snippets.multilineRefused` | This shell does not accept a multi-line paste: nothing was sent. | Ce shell n'accepte pas de collage sur plusieurs lignes : rien n'a été envoyé. |
| `settings.sections.snippets` | Saved commands | Commandes enregistrées |
| `settings.snippets.notSecret` | Saved commands are not encrypted: never put a password in one. | Les commandes enregistrées ne sont pas chiffrées : n'y mettez jamais de mot de passe. |
| `settings.snippets.empty` | No saved command yet. | Aucune commande enregistrée. |
| `settings.snippets.new` | New command | Nouvelle commande |
| `settings.snippets.edit` / `delete` | Edit {{name}} / Delete {{name}} | Modifier {{name}} / Supprimer {{name}} |
| `settings.snippets.deleteConfirm` | Delete the command “{{name}}”? | Supprimer la commande « {{name}} » ? |
| `settings.snippets.name` / `text` / `scope` | Name / Command / Offered | Nom / Commande / Proposée |
| `settings.snippets.everywhere` / `scopeSome` | Everywhere / Only on… | Partout / Seulement sur… |
| `settings.snippets.scopeEmpty` | Choose at least one connection or group. | Choisissez au moins une connexion ou un groupe. |
| `settings.snippets.newTitle` / `editTitle` | New command / Edit {{name}} | Nouvelle commande / Modifier {{name}} |

## Pièges

- **Rien ne s'exécute sans Entrée** : jamais de `\r` final, et plusieurs lignes ne partent qu'entre crochets.
  `term.paste()` d'xterm ne convient pas ici : sans le mode 2004, il envoie les lignes avec des `\r` qui les exécutent.
- `TerminalView.tsx` est près de sa limite : la logique du menu va dans `TerminalMenu.tsx`, l'enregistrement du mode
  dans `paste-mode.ts`.
- Le menu enveloppe le conteneur du terminal avec `ContextMenuTrigger asChild` : le composant enfant propage ses props
  (piège `asChild` d'`AGENTS.md`), sinon le menu ne s'ouvre jamais.
- Sélecteurs zustand : `snippets` brut, puis `useMemo(() => snippetsFor(...))` (pas de `filter` dans le sélecteur).
- `SnippetDialog` : ne rendre les champs qu'une fois le `reset` fait pour la commande ouverte (piège react-hook-form).
- Le texte d'une commande n'apparaît dans aucun toast ni journal (il peut contenir un chemin ou un nom sensible).

## Tests du contrat

### `src/features/terminal/paste-mode.test.ts`

```ts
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
```

### `e2e/snippets.spec.ts`

```ts
// T61b: saved commands go to the terminal from the palette or the terminal menu, never run on their own, and are
// managed in Settings. Mock: "Disk usage" (everywhere), "Restart nginx" (Production), "Pi-hole status" (pi-hole,
// two lines); the mock shell takes a bracketed paste.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openTerminal(page: Page, name: string) {
  await page
    .getByRole("complementary")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .dblclick();
  const screen = page.getByRole("region", { name, exact: true }).locator(".xterm-rows");
  await expect(screen).toContainText(`Welcome to ${name}`);
  return screen;
}

test("the palette offers the tab's commands and sends one without running it", async ({ page }) => {
  const screen = await openTerminal(page, "nas");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: /^Send: / })).toHaveCount(1);
  await page.getByRole("option", { name: "Send: Disk usage" }).click();

  await expect(screen).toContainText("$ df -h");
  await page.waitForTimeout(300);
  await expect(screen).not.toContainText("command not found");
});

test("the terminal menu sends a two-line command as one paste", async ({ page }) => {
  const screen = await openTerminal(page, "pi-hole");
  // `force`: xterm's DOM renderer makes `.xterm-rows` `pointer-events: none` (see e2e/terminal.spec.ts).
  await screen.click({ button: "right", force: true });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Paste" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Saved commands" }).hover();
  await expect(page.getByRole("menuitem", { name: "Restart nginx" })).toHaveCount(0);
  await expectSaneUi(page);
  await page.getByRole("menuitem", { name: "Pi-hole status" }).click();

  await expect(screen).toContainText("pihole status");
  await expect(screen).toContainText("pihole -c -e");
  await page.waitForTimeout(300);
  await expect(screen).not.toContainText("command not found");
});

test("a command created in Settings is offered on its connection only", async ({ page }) => {
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings
    .getByRole("navigation")
    .getByRole("button", { name: "Saved commands", exact: true })
    .click();
  await expect(settings.getByText("never put a password in one")).toBeVisible();
  await expect(settings.getByText("Disk usage", { exact: true })).toBeVisible();
  await settings.getByRole("button", { name: "New command" }).click();

  const dialog = page.getByRole("dialog");
  await expectSaneUi(page);
  await dialog.getByRole("textbox", { name: "Name" }).fill("Uptime");
  await dialog.getByRole("textbox", { name: "Command" }).fill("uptime");
  await dialog.getByRole("radio", { name: "Only on…" }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Choose at least one connection or group.")).toBeVisible();
  await dialog.getByRole("checkbox", { name: "nas", exact: true }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(settings.getByText("Uptime", { exact: true })).toBeVisible();

  await openTerminal(page, "nas");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: "Send: Uptime" })).toBeVisible();
  await page.keyboard.press("Escape");

  await openTerminal(page, "pi-hole");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: "Send: Pi-hole status" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Send: Uptime" })).toHaveCount(0);
});

test("deleting a command asks first", async ({ page }) => {
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings
    .getByRole("navigation")
    .getByRole("button", { name: "Saved commands", exact: true })
    .click();
  await settings.getByRole("button", { name: "Delete Disk usage" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Delete the command “Disk usage”?");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.getByText("Disk usage", { exact: true })).toHaveCount(0);
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T61b`.
2. `paste-mode.ts`, `send-snippet.ts`, `TerminalView.tsx` : `npx vitest run src/features/terminal src/features/snippets`.
3. Mock du shell (collage), palette, `TerminalMenu.tsx` : `npx playwright test e2e/snippets.spec.ts -g "palette|menu"`.
4. `SnippetsSection.tsx`, `SnippetDialog.tsx`, `SettingsView.tsx`, textes :
   `npx playwright test e2e/snippets.spec.ts e2e/settings.spec.ts e2e/palette.spec.ts e2e/shell.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, ligne « Saved commands » dans le tableau du `README.md`, commit
   `feat: send saved commands from the palette and the terminal menu, manage them in Settings (T61b)`.

## Critères d'acceptation

- [x] `npm run review` passe, et `node scripts/contract-tests.mjs T61b --check` affiche `OK` partout.
- [x] `grep -rn "term.paste\|\.paste(" src/features/snippets` ne trouve rien (le collage d'xterm exécuterait les lignes).
- [x] Aucune nouvelle exception `project-rules: allow`.
- [ ] Dans les Paramètres, une ligne de commande tient sur une hauteur : nom, première ligne en police fixe tronquée,
  portée, puis les deux boutons alignés à droite (à l'écran).
- [ ] Le dialogue « Nouvelle commande » : la zone « Commande » en police fixe, la liste « Seulement sur… » défile si
  elle dépasse (à l'écran).

## À regarder par Florian

`npm run tauri dev` : enregistre une commande de deux lignes, envoie-la dans une vraie session bash (clic droit dans
le terminal) : les deux lignes apparaissent à l'invite et rien ne s'exécute avant Entrée. Même essai dans un `sh`
(`dash`) sans collage entre crochets : un toast dit que rien n'a été envoyé.
