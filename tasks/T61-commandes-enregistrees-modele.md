# T61 — Commandes enregistrées : modèle, `snippets.json`, commandes, ipc et mock

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T60 |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Commandes enregistrées » ; `docs/05-modele-donnees.md` § 1, § 4 ; `docs/06-securite.md` S1, S7, S9 ; `docs/01-architecture.md` § 4.1, § 4.4 |
| **Livrable** | `src-tauri/src/store/snippets.rs` (nouveau), `store/mod.rs`, `state.rs` (verrou), `commands/snippets.rs` (nouveau), `commands/mod.rs`, `lib.rs`, bindings ; `src/lib/ipc.ts`, `src/lib/mock/snippets.ts` (nouveau), `mock/data.ts` (`MockState`), `ipc-mock.ts`, `src/features/snippets/snippet-model.ts` (nouveau), `src/features/snippets/store.ts` (nouveau), `App.tsx` (chargement) ; `src-tauri/src/store/snippets_tests.rs`, `src-tauri/src/commands/ipc_snippets_tests.rs`, `src/features/snippets/snippet-model.test.ts` |

## Pourquoi

Les mêmes commandes (`df -h`, un redémarrage de service, une suite de vérifications) se retapent à la main dans chaque
session. Cette fiche pose les données et leur stockage ; l'interface (palette, menu du terminal, Paramètres) vient en
T61b.

## À réutiliser (ne pas réécrire)

- `store/file.rs` : `write_json_atomic` (0600, atomique, S9), `read`, `quarantine` (`<fichier>.corrupt-<ms>`).
- `store/tabs.rs` (T60) : même forme de fichier versionné `{ "version": 1, … }`, à imiter (sans copier : la règle
  « module presque identique » de `npm run rules` veille).
- `crate::clock::now_ms()`, `AppError::validation(field, reason)` (le message commence par `"<field>: "`).
- `compareNames` (`features/connections/sections.ts`) pour l'ordre alphabétique ; `notifyError` (`lib/errors.ts`).

## Contrat — Rust

### `store/snippets.rs`

```rust
/// A saved command: a name, a text sent to the terminal, and where it is offered. Not a secret (S1): the UI says
/// so, and nothing here is ever encrypted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Snippet {
    pub id: Uuid,
    pub name: String,
    /// One or more lines, `\n` only; sent with a bracketed paste, never with a final Enter.
    pub text: String,
    /// Where it is offered. Empty: everywhere (quick connections included).
    pub scope: Vec<SnippetScope>,
}

/// One place a snippet is offered: a saved connection, or every connection of a group.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "camelCase")]
#[ts(export)]
pub enum SnippetScope {
    Connection { id: Uuid },
    Group { id: Uuid },
}

/// What the UI sends to create or change a snippet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SnippetInput {
    pub name: String,
    pub text: String,
    pub scope: Vec<SnippetScope>,
}

pub const SNIPPETS_FILE: &str = "snippets.json";
pub const MAX_SNIPPETS: usize = 200;
/// In characters, after trimming.
pub const MAX_SNIPPET_NAME: usize = 100;
/// In bytes, after normalizing.
pub const MAX_SNIPPET_TEXT: usize = 16 * 1024;

/// The saved snippets, in order. No file: none. An unreadable file (bad JSON, bad shape): moved aside with
/// `file::quarantine`, then none, with a `log::warn!` (never lost, never silently overwritten). A newer version:
/// `ErrorKind::Store`, and the file is left where it is.
pub fn load_snippets(config_dir: &Path, now_ms: i64) -> AppResult<Vec<Snippet>>;
/// Replace `snippets.json` (`{ "version": 1, "snippets": [...] }`, mode 0600). More than `MAX_SNIPPETS`:
/// `AppError::validation("snippets", …)`, nothing written.
pub fn save_snippets(config_dir: &Path, snippets: &[Snippet]) -> AppResult<()>;
/// Check and clean an input (a new value, the input untouched):
/// - `name`: trimmed; empty, longer than `MAX_SNIPPET_NAME`, or with a control character → `validation("name", …)`;
/// - `text`: `\r\n` and lone `\r` become `\n`, trailing white space and line breaks removed; empty, longer than
///   `MAX_SNIPPET_TEXT`, or with a control character other than `\n` and `\t` → `validation("text", …)`;
/// - `scope`: every id must be one of `connection_ids` (for `Connection`) or `group_ids` (for `Group`), else
///   `validation("scope", …)`; a repeated entry is dropped, the order kept.
pub fn normalize_snippet(
    input: &SnippetInput,
    connection_ids: &[Uuid],
    group_ids: &[Uuid],
) -> AppResult<SnippetInput>;
```

- Le message d'une erreur ne recopie **jamais** le texte de la commande (S7) : il nomme le champ et la règle.

### Commandes (`commands/snippets.rs`)

```rust
#[tauri::command] pub async fn snippets_list(state) -> AppResult<Vec<Snippet>>;
#[tauri::command] pub async fn snippet_create(state, input: SnippetInput) -> AppResult<Snippet>;
#[tauri::command] pub async fn snippet_update(state, id: Uuid, input: SnippetInput) -> AppResult<Snippet>;
#[tauri::command] pub async fn snippet_delete(state, id: Uuid) -> AppResult<()>;
```

- Chaque commande qui écrit **relit** le fichier, applique le changement, puis le réécrit, sous un verrou :
  `AppState` gagne `snippets_lock: tokio::sync::Mutex<()>` (deux créations rapprochées ne s'écrasent pas).
- `create` : `normalize_snippet` avec les ids de connexions et de groupes du store, un `Uuid::new_v4()`, ajout **en
  fin** de liste. `update` : id inconnu → `AppError::not_found`. `delete` : id inconnu → `not_found`.
- Un `load_snippets` en erreur (version plus récente) est renvoyé tel quel par les quatre commandes, et rien n'est
  écrit.
- Les quatre dans `invoke_handler()`, puis `npm run bindings`.

## Contrat — Frontend

- `ipc.ts` : `snippetsList()`, `snippetCreate(input)`, `snippetUpdate(id, input)`, `snippetDelete(id)` (clés JSON
  `{ input }`, `{ id, input }`, `{ id }`).
- **Mock** (`src/lib/mock/snippets.ts`) : `MockState` gagne `snippets: Snippet[]`, rempli au départ par
  `MOCK_SNIPPETS` (exporté), dans cet ordre :

  | id | name | text | scope |
  |---|---|---|---|
  | `c1000000-0000-4000-8000-000000000001` | `Disk usage` | `df -h` | partout |
  | `c1000000-0000-4000-8000-000000000002` | `Restart nginx` | `sudo systemctl restart nginx` puis, à la ligne, `systemctl status nginx --no-pager` | groupe Production |
  | `c1000000-0000-4000-8000-000000000003` | `Pi-hole status` | `pihole status` puis, à la ligne, `pihole -c -e` | connexion pi-hole |

  Le mock refuse un nom vide (après `trim`) et un texte vide avec `validation`, et un id inconnu avec `notFound`,
  comme le backend.
- `src/features/snippets/snippet-model.ts` :

```ts
/** The snippets offered on a tab: those offered everywhere, plus those scoped to its connection or to its group.
 *  A quick target (`null`) gets only the ones offered everywhere. Sorted by name (`compareNames`). A scope whose ids
 *  all point to deleted items offers the snippet nowhere. */
export function snippetsFor(snippets: readonly Snippet[], connection: Connection | null): Snippet[];

/** What to write to the terminal for `text`, or `null` when nothing may be sent:
 *  - every control character except `\n` and `\t` is removed (an ESC could end the paste early), and so are trailing
 *    white space and line breaks;
 *  - `bracketed` (the shell asked for bracketed paste): `ESC[200~` + text with each line break as `\r` + `ESC[201~`;
 *  - not bracketed: the single line as is; several lines → `null` (they would run one by one);
 *  - nothing left → `null`. */
export function snippetPayload(text: string, bracketed: boolean): string | null;
```

- `src/features/snippets/store.ts` : `useSnippets` (zustand) avec `snippets: readonly Snippet[]`, `load()`,
  `create(input)`, `update(id, input)`, `remove(id)`. Chaque appel `ipc.*` est dans un `try/catch` qui appelle
  `notifyError` ; `create` et `update` renvoient `true` en cas de succès, `false` sinon (le dialogue de T61b reste
  ouvert). Le store remplace la liste, il ne la mute jamais.
- `App.tsx` : `useSnippets.getState().load()` au démarrage, à côté du chargement des réglages.

## Pièges

- `snippets.json` à part de `connections.json` : la version de ce dernier ne change pas (cadrage de `docs/10`), et un
  export de connexions (T32) n'emporte pas les commandes.
- Un fichier illisible ne doit **jamais** être remplacé en silence par une liste vide : c'est la quarantaine qui le
  protège (sinon la création suivante effacerait toutes les commandes).
- `snippetPayload` filtre lui aussi les caractères de contrôle, même si le backend les refuse déjà : un `ESC[201~`
  glissé dans le texte terminerait le collage, et la suite s'exécuterait.
- `snippet-model.ts` est pur : aucun accès au store ni à `ipc`.

## Tests du contrat

### `src-tauri/src/store/snippets_tests.rs` (nouveau ; `#[cfg(test)] mod snippets_tests;` dans `store/mod.rs`)

```rust
//! T61: saved commands live in `snippets.json`, private and validated; an unreadable file is put aside, never lost.
use std::os::unix::fs::PermissionsExt;

use uuid::Uuid;

use super::snippets::{
    MAX_SNIPPET_TEXT, MAX_SNIPPETS, Snippet, SnippetInput, SnippetScope, load_snippets,
    normalize_snippet, save_snippets,
};
use crate::error::ErrorKind;

fn input(name: &str, text: &str) -> SnippetInput {
    SnippetInput {
        name: name.into(),
        text: text.into(),
        scope: Vec::new(),
    }
}

fn snippet(name: &str) -> Snippet {
    Snippet {
        id: Uuid::new_v4(),
        name: name.into(),
        text: "uptime".into(),
        scope: Vec::new(),
    }
}

fn refused(input: &SnippetInput, connections: &[Uuid], groups: &[Uuid], field: &str) {
    let error = normalize_snippet(input, connections, groups).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert!(
        error.message.starts_with(&format!("{field}:")),
        "{}",
        error.message
    );
}

#[test]
fn snippets_come_back_in_order_from_a_private_file() {
    let dir = tempfile::tempdir().unwrap();
    assert!(load_snippets(dir.path(), 1).unwrap().is_empty(), "no file, no snippet");

    let group = Uuid::new_v4();
    let saved = vec![
        snippet("b"),
        Snippet {
            scope: vec![SnippetScope::Group { id: group }],
            ..snippet("a")
        },
    ];
    save_snippets(dir.path(), &saved).unwrap();
    assert_eq!(load_snippets(dir.path(), 1).unwrap(), saved);

    let file = dir.path().join("snippets.json");
    let mode = std::fs::metadata(&file).unwrap().permissions().mode() & 0o777;
    assert_eq!(mode, 0o600);
    let json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(&file).unwrap()).unwrap();
    assert_eq!(json["version"], 1);
    assert_eq!(
        json["snippets"][1]["scope"][0],
        serde_json::json!({ "type": "group", "id": group.to_string() })
    );
}

#[test]
fn an_unreadable_file_is_put_aside_and_a_newer_one_refused() {
    let dir = tempfile::tempdir().unwrap();
    let file = dir.path().join("snippets.json");
    std::fs::write(&file, "{ not json").unwrap();
    assert!(load_snippets(dir.path(), 42).unwrap().is_empty());
    assert!(!file.exists());
    assert!(dir.path().join("snippets.json.corrupt-42").exists());

    std::fs::write(&file, r#"{ "version": 99, "snippets": [] }"#).unwrap();
    let error = load_snippets(dir.path(), 43).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Store);
    assert!(file.exists(), "a newer file is never moved");
}

#[test]
fn too_many_snippets_are_refused_and_nothing_is_written() {
    let dir = tempfile::tempdir().unwrap();
    let many: Vec<Snippet> = (0..=MAX_SNIPPETS).map(|i| snippet(&i.to_string())).collect();
    assert_eq!(
        save_snippets(dir.path(), &many).unwrap_err().kind,
        ErrorKind::Validation
    );
    assert!(!dir.path().join("snippets.json").exists());
}

#[test]
fn a_snippet_is_trimmed_and_keeps_its_lines() {
    let clean =
        normalize_snippet(&input("  Disk usage ", "df -h\r\ndu -sh *\rls\n\n  "), &[], &[]).unwrap();
    assert_eq!(clean.name, "Disk usage");
    assert_eq!(clean.text, "df -h\ndu -sh *\nls");

    let tabbed = normalize_snippet(&input("t", "printf 'a\tb'"), &[], &[]).unwrap();
    assert_eq!(tabbed.text, "printf 'a\tb'");
}

#[test]
fn bad_names_texts_and_scopes_are_refused_without_echoing_the_text() {
    refused(&input("   ", "ls"), &[], &[], "name");
    refused(&input(&"n".repeat(101), "ls"), &[], &[], "name");
    refused(&input("a\u{7}b", "ls"), &[], &[], "name");
    refused(&input("empty", " \n "), &[], &[], "text");
    refused(&input("big", &"x".repeat(MAX_SNIPPET_TEXT + 1)), &[], &[], "text");
    let error = normalize_snippet(&input("esc", "ls\u{1b}[201~secret-ish"), &[], &[]).unwrap_err();
    assert!(error.message.starts_with("text:"));
    assert!(!error.message.contains("secret-ish"), "{}", error.message);

    let known = Uuid::new_v4();
    let group = Uuid::new_v4();
    let scoped = |scope: Vec<SnippetScope>| SnippetInput {
        scope,
        ..input("s", "ls")
    };
    refused(
        &scoped(vec![SnippetScope::Connection { id: Uuid::new_v4() }]),
        &[known],
        &[group],
        "scope",
    );
    // A group id is not a connection id.
    refused(
        &scoped(vec![SnippetScope::Connection { id: group }]),
        &[known],
        &[group],
        "scope",
    );
    let deduped = normalize_snippet(
        &scoped(vec![
            SnippetScope::Group { id: group },
            SnippetScope::Connection { id: known },
            SnippetScope::Group { id: group },
        ]),
        &[known],
        &[group],
    )
    .unwrap();
    assert_eq!(
        deduped.scope,
        vec![
            SnippetScope::Group { id: group },
            SnippetScope::Connection { id: known }
        ]
    );
}
```

### `src-tauri/src/commands/ipc_snippets_tests.rs` (nouveau)

```rust
//! The snippet commands (T61) through Tauri's real IPC layer, with the keys sent by `ipc.ts`.
use serde_json::json;

use super::ipc_tests::{invoke, mock_app, ok};

#[test]
fn the_snippet_commands_accept_the_arguments_sent_by_ipc_ts() {
    let dir = tempfile::tempdir().unwrap();
    let (_app, webview) = mock_app(dir.path());

    assert_eq!(ok(&webview, "snippets_list", json!({})), json!([]));
    let created = ok(
        &webview,
        "snippet_create",
        json!({ "input": { "name": " Disk usage ", "text": "df -h\n", "scope": [] } }),
    );
    assert_eq!(created["name"], "Disk usage");
    assert_eq!(created["text"], "df -h");
    let id = created["id"].clone();

    let updated = ok(
        &webview,
        "snippet_update",
        json!({ "id": id, "input": { "name": "Disk", "text": "df -h /", "scope": [] } }),
    );
    assert_eq!(updated["id"], id);
    assert_eq!(ok(&webview, "snippets_list", json!({}))[0]["text"], "df -h /");

    ok(&webview, "snippet_delete", json!({ "id": id }));
    assert_eq!(ok(&webview, "snippets_list", json!({})), json!([]));
    let error = invoke(&webview, "snippet_delete", json!({ "id": id })).unwrap_err();
    assert_eq!(error["kind"], "notFound", "{error}");
}

#[test]
fn a_scope_on_an_unknown_connection_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let (_app, webview) = mock_app(dir.path());
    let error = invoke(
        &webview,
        "snippet_create",
        json!({ "input": {
            "name": "x",
            "text": "ls",
            "scope": [{ "type": "connection", "id": "5b6f2d3e-0000-4000-8000-000000000099" }]
        } }),
    )
    .unwrap_err();
    assert_eq!(error["kind"], "validation", "{error}");
}
```

### `src/features/snippets/snippet-model.test.ts`

```ts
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
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T61`.
2. `store/snippets.rs`, `state.rs`, `commands/snippets.rs`, `lib.rs` : `cd src-tauri && cargo test --lib store
   commands`, puis `npm run bindings`.
3. `ipc.ts`, mock, `snippet-model.ts`, `store.ts`, `App.tsx` : `npm run typecheck`, puis
   `npx vitest run src/features/snippets src/lib`.
4. `npm run format`, `npm run review`, cases, statut, commit `feat: saved commands model, storage and IPC (T61)`.

## Critères d'acceptation

- [x] `npm run review` passe, et `node scripts/contract-tests.mjs T61 --check` affiche `OK` partout.
- [x] `grep -c "snippets_list\|snippet_create\|snippet_update\|snippet_delete" src-tauri/src/lib.rs` compte 4.
- [x] `grep -rn "snippets" src-tauri/src/store/mod.rs` ne montre aucun changement de `STORE_VERSION`.
- [x] Aucune nouvelle exception `project-rules: allow`.

## À regarder par Florian

Rien à l'écran dans cette fiche (l'interface vient en T61b). Après T61b : `cat ~/.config/tunl/snippets.json`.
