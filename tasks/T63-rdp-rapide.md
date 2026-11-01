# T63 — RDP rapide sans enregistrer

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T62b |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « RDP rapide » ; `docs/01-architecture.md` § 8 (RDP) ; `docs/06-securite.md` S4, S5 ; `docs/04-ecrans.md` § 4 (palette), § 7 (onglet RDP) ; `tasks/T51-palette-menus.md` § « Contrat — Frontend » (le comportement que cette fiche remplace) |
| **Livrable** | `src-tauri/src/rdp/session.rs` (`resolve_quick_rdp`), `commands/rdp.rs` (`rdp_open_quick`), `lib.rs` ; `src/lib/ipc.ts`, `src/lib/mock/rdp-session.ts`, `src/features/sessions/store.ts` (`openBackend`), `open-session.ts`, `palette/CommandPalette.tsx`, `home/HomeView.tsx`, `rdp/RdpCard.tsx` ; `src-tauri/src/rdp/quick_tests.rs`, `src-tauri/src/commands/ipc_rdp_quick_tests.rs`, `src/features/sessions/quick-rdp.test.ts`, `e2e/home-quick-rdp.spec.ts`, `e2e/palette.spec.ts`, `e2e/palette-groups.spec.ts` |

## Pourquoi

Depuis T51, `rdp://hôte` ouvre l'éditeur prérempli : un bureau à distance vu une fois oblige à créer une connexion.
T63 ouvre directement un onglet RDP, comme la connexion rapide SSH. « Enregistrer comme nouvelle connexion… » reste
proposé dans la palette.

## À réutiliser (ne pas réécrire)

- `rdp_open` (`commands/rdp.rs`) : tout son déroulé (client détecté, tâche lancée, nettoyage) sert aussi à la cible
  rapide. **Extraire** la partie commune (enregistrer l'onglet, lancer `run_rdp_session`, nettoyer) dans une fonction
  privée appelée par les deux commandes : deux corps presque identiques font échouer `npm run rules`.
- `normalize_connection_input` + `ConnectionInput::template(Protocol::Rdp)` : la validation d'une cible rapide SSH
  (`resolve_target`, `ssh/session.rs`) montre comment valider une adresse comme une connexion.
- `formatQuickTarget` (`quick-connect.ts`) : `user@host[:port]`, le port omis quand c'est celui du protocole.
- `runRdp` du mock (`mock/rdp-session.ts`), à réutiliser pour la cible rapide (sans réveil ni bastion).

## Contrat — Rust

```rust
/// A quick RDP target typed on the fly (T63): checked like a saved connection (host, port, user: S5), direct
/// only (`via: None`), `RdpSettings::default()`, `connection_id` = `Uuid::nil()`. Its name is
/// `[user@]host[:port]`, the port left out when it is 3389.
pub fn resolve_quick_rdp(
    host: &str,
    port: u16,
    username: Option<&str>,
    store: &Store,
) -> AppResult<RdpTarget>;
```

```rust
/// Open an RDP tab on an address typed on the fly: no saved connection, no password (FreeRDP asks in its own
/// window), no wake, no bastion. The address is checked before the client is looked for.
#[tauri::command]
pub async fn rdp_open_quick(
    state: State<'_, AppState>,
    session_id: Uuid,
    host: String,
    port: u16,
    username: Option<String>,
    on_event: Channel<SessionEvent>,
) -> AppResult<()>;
```

- Dans `invoke_handler()`. Aucun type nouveau : pas de `npm run bindings` nécessaire.

## Contrat — Frontend

- `ipc.ts` : `rdpOpenQuick(sessionId, host, port, username, onEvent)` (clés
  `{ sessionId, host, port, username, onEvent }`, le `Channel` construit comme pour `rdpOpen`).
- `openBackend` (`sessions/store.ts`) : un onglet RDP sur une cible `quick` passe par `rdpOpenQuick`, sur une cible
  `saved` par `rdpOpen` (inchangé). « Relancer » (reconnexion) rappelle donc la bonne commande.
- `openQuickSession(target)` (`open-session.ts`) accepte de nouveau les deux protocoles : une cible `rdp` ouvre un
  onglet `rdp` sur `{ type: "quick", host, port, username }`, titré `formatQuickTarget(target)` ; une cible `ssh` ne
  change pas.
- **Palette** (remplace le contrat de T51 sur ce point) : pour une cible `rdp`, le groupe « Connexion rapide » propose
  d'abord « RDP vers {{target}} » (`palette.quickConnectTo`, avec le protocole de la cible), puis « Enregistrer comme
  nouvelle connexion… » ; Entrée ouvre l'onglet. Le libellé SSH ne change pas.
- **Accueil** : une adresse `rdp://` dans le champ de connexion rapide ouvre l'onglet, comme une adresse SSH ; plus
  d'éditeur.
- **Carte RDP** : pour une cible rapide, l'adresse affichée est `[user@]host:port` (la cible elle-même) ; « Modifier
  la connexion » n'apparaît pas (il n'y a pas de connexion).
- **Mock** : `rdp_open_quick` refuse une adresse invalide (`isValidHost`, port hors de 1–65535) avec `validation`
  sans émettre d'événement, puis déroule les étapes de `runRdp` sans réveil ni bastion : `launch`, `connected`, les
  deux lignes de journal (`connected to <host>`). Il ne quitte jamais de lui-même.
- T60 n'enregistre jamais un onglet sur une cible rapide (`savedTabsOf`) : rien à changer.

## Pièges

- Aucun mot de passe : ni lu, ni demandé par TunL. FreeRDP le demande dans sa propre fenêtre (S4 inchangé).
- Le titre d'un onglet RDP rapide passe par `formatQuickTarget`, pas `quickTitle` (qui ne connaît que le port 22).
- cmdk choisit le premier élément **rendu** : « RDP vers … » doit précéder « Enregistrer comme nouvelle
  connexion… » pour qu'Entrée ouvre l'onglet.
- `home-quick-rdp.spec.ts`, `palette.spec.ts` et `palette-groups.spec.ts` : les versions ci-dessous **remplacent**
  les précédentes (fiches T21/T51 et revue de T51) ; seuls les tests RDP changent.

## Tests du contrat

### `src-tauri/src/rdp/quick_tests.rs` (nouveau ; `#[cfg(test)] mod quick_tests;` dans `rdp/mod.rs`)

```rust
//! T63: a quick RDP target is direct, with the default settings, and checked like a saved connection.
use super::session::resolve_quick_rdp;
use crate::error::ErrorKind;
use crate::model::RdpSettings;
use crate::store::Store;

#[test]
fn a_quick_target_is_direct_with_the_default_settings() {
    let store = Store::default();
    let target = resolve_quick_rdp("10.0.0.9", 3389, Some("admin"), &store).unwrap();
    assert_eq!(target.host, "10.0.0.9");
    assert_eq!(target.port, 3389);
    assert_eq!(target.username.as_deref(), Some("admin"));
    assert_eq!(target.name, "admin@10.0.0.9");
    assert_eq!(target.settings, RdpSettings::default());
    assert!(target.via.is_none());

    let bare = resolve_quick_rdp("win-02", 3390, None, &store).unwrap();
    assert_eq!(bare.name, "win-02:3390");
    assert_eq!(bare.username, None);
}

#[test]
fn a_bad_address_is_refused() {
    let store = Store::default();
    for host in ["", "bad host", "a\nb", "/v:evil"] {
        let error = resolve_quick_rdp(host, 3389, None, &store).unwrap_err();
        assert_eq!(error.kind, ErrorKind::Validation, "{host:?}");
    }
    let error = resolve_quick_rdp("10.0.0.9", 0, None, &store).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    let error = resolve_quick_rdp("10.0.0.9", 3389, Some("ad\nmin"), &store).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
}
```

### `src-tauri/src/commands/ipc_rdp_quick_tests.rs` (nouveau)

```rust
//! `rdp_open_quick` (T63) through Tauri's real IPC layer, with the keys sent by `ipc.ts`: a bad address is
//! refused after the arguments are read, before any client is looked for.
use serde_json::json;

use super::ipc_tests::{invoke, mock_app};

#[test]
fn rdp_open_quick_accepts_the_arguments_sent_by_ipc_ts() {
    let dir = tempfile::tempdir().unwrap();
    let (_app, webview) = mock_app(dir.path());
    let error = invoke(
        &webview,
        "rdp_open_quick",
        json!({
            "sessionId": "5b6f2d3e-0000-4000-8000-000000000063",
            "host": "bad host",
            "port": 3389,
            "username": null,
            "onEvent": "__CHANNEL__:1"
        }),
    )
    .unwrap_err();
    assert_eq!(error["kind"], "validation", "{error}");
}
```

### `src/features/sessions/quick-rdp.test.ts`

```ts
// T63: an RDP address opens a quick RDP tab, through `rdp_open_quick`, again on Relaunch, and is never saved.
import { afterEach, describe, expect, test, vi } from "vitest";
import { parseQuickConnect } from "@/features/palette/quick-connect";
import { ipc } from "@/lib/ipc";
import { openQuickSession } from "./open-session";
import { savedTabsOf } from "./restore-tabs";
import { useSessions } from "./store";

afterEach(() => {
  vi.restoreAllMocks();
  useSessions.setState({ sessions: [], activeId: null, closing: null });
});

describe("quick RDP", () => {
  test("an RDP address opens an RDP tab on a quick target", () => {
    const quick = vi.spyOn(ipc, "rdpOpenQuick").mockResolvedValue(undefined);
    const saved = vi.spyOn(ipc, "rdpOpen").mockResolvedValue(undefined);
    const target = parseQuickConnect("rdp://admin@10.0.0.9");
    if (!target) throw new Error("the address should parse");
    openQuickSession(target);

    const [session] = useSessions.getState().sessions;
    expect(session.kind).toBe("rdp");
    expect(session.title).toBe("admin@10.0.0.9");
    expect(session.target).toEqual({
      type: "quick",
      host: "10.0.0.9",
      port: 3389,
      username: "admin",
    });
    expect(quick).toHaveBeenCalledWith(session.runId, "10.0.0.9", 3389, "admin", expect.any(Function));
    expect(saved).not.toHaveBeenCalled();
    expect(savedTabsOf(useSessions.getState().sessions)).toEqual([]);
  });

  test("Relaunch calls the quick command again, with a new run", () => {
    const quick = vi.spyOn(ipc, "rdpOpenQuick").mockResolvedValue(undefined);
    const target = parseQuickConnect("rdp://win-02:3390");
    if (!target) throw new Error("the address should parse");
    openQuickSession(target);
    const [first] = useSessions.getState().sessions;
    expect(first.title).toBe("win-02:3390");

    useSessions.getState().reconnect(first.id);
    const [again] = useSessions.getState().sessions;
    expect(again.runId).not.toBe(first.runId);
    expect(quick).toHaveBeenLastCalledWith(again.runId, "win-02", 3390, null, expect.any(Function));
  });
});
```

### `e2e/home-quick-rdp.spec.ts` (remplace la version de la revue de T51)

```ts
// T63: an RDP address in the home quick connect field opens an RDP tab at once; no connection is saved.
import { expect, test } from "./support/test.ts";

test("an RDP address in the home field opens an RDP tab, nothing saved", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+Shift+W");
  await page.keyboard.press("Control+Shift+W");
  await expect(page.getByRole("tab")).toHaveCount(0);

  const field = page.getByPlaceholder("user@host[:port] — quick connect");
  await field.fill("rdp://admin@10.0.0.9");
  await field.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("admin@10.0.0.9");

  const card = page.getByRole("region", { name: "Remote desktop admin@10.0.0.9" });
  await expect(card).toContainText("Session open");
  await expect(card).toContainText("admin@10.0.0.9:3389");
  await expect(page.getByRole("button", { name: "Edit connection" })).toHaveCount(0);
  await expect(
    page.getByRole("complementary").getByRole("button", { name: /^admin@10\.0\.0\.9/ }),
  ).toHaveCount(0);
});
```

### `e2e/palette.spec.ts` (remplace la version de T51)

```ts
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

function palette(page: Page) {
  return page.getByRole("dialog");
}

test("the palette finds a connection by host, and Alt+Enter edits it", async ({ page }) => {
  await page.keyboard.press("Control+Shift+P");
  await palette(page).getByRole("combobox").fill("10.0.0.12");
  await expect(palette(page).getByRole("option", { name: /web-01/ })).toBeVisible();
  await expectSaneUi(page);
  await page.keyboard.press("Alt+Enter");
  await expect(
    page.getByRole("dialog").getByRole("heading", { name: "Edit web-01" }),
  ).toBeVisible();
});

test("Enter on a connection opens it in a new tab", async ({ page }) => {
  await page.getByRole("button", { name: /Search or connect/ }).click();
  await palette(page).getByRole("combobox").fill("pi-hole");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("pi-hole");
});

test("quick connect can be saved as a new connection", async ({ page }) => {
  await page.keyboard.press("Control+Shift+T");
  await palette(page).getByRole("combobox").fill("deploy@10.5.5.5:2222");
  await expect(
    palette(page).getByRole("option", { name: "SSH to deploy@10.5.5.5:2222" }),
  ).toBeVisible();
  await palette(page).getByRole("option", { name: "Save as a new connection…" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("heading", { name: "New connection" })).toBeVisible();
  await expect(editor.getByLabel("Host", { exact: true })).toHaveValue("10.5.5.5");
  await expect(editor.getByLabel("Port", { exact: true })).toHaveValue("2222");
  await expect(editor.getByLabel("Username", { exact: true })).toHaveValue("deploy");
  await expect(editor.getByRole("button", { name: "Save", exact: true })).toBeEnabled();
});

test("rdp:// opens a quick RDP tab, and can still be saved", async ({ page }) => {
  // T63 (replaces T51's): Enter on an RDP address opens an RDP tab at once; the palette still offers to save it.
  await page.keyboard.press("Control+Shift+P");
  await palette(page).getByRole("combobox").fill("rdp://win-02");
  await expect(palette(page).getByRole("option", { name: "RDP to win-02" })).toBeVisible();
  await expect(
    palette(page).getByRole("option", { name: "Save as a new connection…" }),
  ).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("win-02");
  await expect(page.getByRole("region", { name: "Remote desktop win-02" })).toContainText(
    "win-02:3389",
  );
});

test("F1 lists the keyboard shortcuts", async ({ page }) => {
  await page.keyboard.press("F1");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await expect(dialog.getByText("Command palette")).toBeVisible();
  await expect(dialog.getByText("Go to tab 1…8")).toBeVisible();
  await expectSaneUi(page);
});
```

### `e2e/palette-groups.spec.ts` (remplace la version de T51)

```ts
// T51: the palette hides empty groups, an RDP address can still be saved as a connection (T63: Enter opens it
// at once), and the favorite item of the connection menu is a plain action.
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

function headings(page: Page) {
  return page.locator("[cmdk-group-heading]");
}

test("a search shows only the groups that have something", async ({ page }) => {
  await page.keyboard.press("Control+Shift+P");
  await page.keyboard.type("web");
  await expect(headings(page).filter({ hasText: /^Connections$/ })).toHaveCount(1);
  await expect(headings(page).filter({ hasText: /^Actions$/ })).toHaveCount(0);

  await page.keyboard.press("Control+a");
  await page.keyboard.type("settings");
  await expect(headings(page).filter({ hasText: /^Actions$/ })).toHaveCount(1);
  await expect(headings(page).filter({ hasText: /^Connections$/ })).toHaveCount(0);
});

test("Save as a new connection… on an RDP address opens the editor filled in", async ({ page }) => {
  await page.keyboard.press("Control+Shift+T");
  await page.keyboard.type("rdp://10.0.0.9");
  await page.getByRole("option", { name: "Save as a new connection…" }).click();
  const editor = page.getByRole("dialog");
  await expect(editor.getByRole("heading", { name: "New connection" })).toBeVisible();
  await expect(editor.getByRole("radio", { name: "RDP", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(editor.getByRole("textbox", { name: /^Host/ })).toHaveValue("10.0.0.9");
  await expect(editor.getByRole("textbox", { name: /^Port/ })).toHaveValue("3389");
});

test("the favorite item of the connection menu is a plain action", async ({ page }) => {
  await page
    .getByRole("complementary")
    .getByRole("button", { name: /^web-01/ })
    .first()
    .click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Remove from favorites" })).toBeVisible();
  await expect(menu.getByRole("menuitemcheckbox")).toHaveCount(0);
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T63`.
2. `resolve_quick_rdp`, `rdp_open_quick` (avec la partie commune extraite de `rdp_open`), `lib.rs` :
   `cd src-tauri && cargo test --lib rdp commands`.
3. `ipc.ts`, mock, `store.ts`, `open-session.ts` : `npx vitest run src/features/sessions src/lib`.
4. Palette, accueil, carte : `npx playwright test e2e/home-quick-rdp.spec.ts e2e/palette.spec.ts
   e2e/palette-groups.spec.ts e2e/rdp.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, ligne du `README.md` (connexion rapide RDP), commit
   `feat: open a quick RDP tab from an rdp:// address, without saving it (T63)`.

## Critères d'acceptation

- [x] `npm run review` passe (le seul échec e2e est `review-lot6`, préexistant, hors T63), et `node scripts/contract-tests.mjs T63 --check` affiche `OK` partout.
- [x] `grep -c "rdp_open_quick" src-tauri/src/lib.rs` compte 1.
- [x] Aucune nouvelle exception `project-rules: allow`.
- [ ] La carte d'un onglet RDP rapide : titre et adresse sur deux lignes, sans bouton « Modifier la connexion » (à
  l'écran).

## À regarder par Florian

`npm run tauri dev` (FreeRDP 3 installé) : `Ctrl+Shift+T`, `rdp://<ton poste Windows>`, Entrée : FreeRDP s'ouvre et
demande le mot de passe dans sa fenêtre. `cat /proc/<pid de FreeRDP>/cmdline` ne montre que `/args-from:stdin`. Au
redémarrage de TunL, cet onglet n'est pas proposé à la réouverture.
