# T62 — Clés SSH : générer une paire ed25519

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T61b |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Clés SSH » ; `docs/06-securite.md` S1, S2, S3, S7, S8, S9 ; `docs/04-ecrans.md` § 3 (onglet Authentification), § 10 (Paramètres → SSH) ; `docs/01-architecture.md` § 4.1 |
| **Livrable** | `src-tauri/Cargo.toml` (`rand`), `src-tauri/src/ssh/keygen.rs` (nouveau, `pub mod keygen;` dans `ssh/mod.rs`), `commands/keys.rs` (nouveau), `commands/mod.rs`, `lib.rs`, bindings ; `src/lib/ipc.ts`, `src/lib/mock/keys.ts` (nouveau), `ipc-mock.ts`, `src/features/keys/key-names.ts` (nouveau), `src/features/keys/store.ts` (nouveau), `src/features/keys/GenerateKeyDialog.tsx` (nouveau), `src/features/keys/SshKeysList.tsx` (nouveau), `settings/sections/SshSection.tsx`, `connections/editor/AuthTab.tsx`, `en.json` / `fr.json` ; `src-tauri/src/ssh/keygen_tests.rs`, `src-tauri/src/commands/ipc_keys_tests.rs`, `src/features/keys/key-names.test.ts`, `e2e/ssh-keys.spec.ts` |

## Pourquoi

Passer une connexion en « Clé privée » demande aujourd'hui d'ouvrir un terminal pour `ssh-keygen`. TunL crée la paire
lui-même ; T62b l'installera sur un serveur.

## À réutiliser (ne pas réécrire)

- `russh::keys::{PrivateKey, PublicKey, Algorithm, HashAlg}` (crate `ssh-key` réexportée, fonctionnalités `ed25519`
  et `encryption` déjà actives) : `PrivateKey::random`, `encrypt`, `to_openssh`, `public_key().to_openssh()`,
  `fingerprint(HashAlg::Sha256)`.
- `SecretValue` (`secrets.rs`) : le type des secrets reçus de l'UI (zéroïsé, `Debug` masqué), comme `secret_set`.
- `writeClipboardText` (`lib/clipboard.ts`), `notifyError`, `SettingGroup`, `Dialog`, `Input`, `Field`.
- L'onglet Authentification (`AuthTab.tsx`) : le champ `sshKeyPath` (react-hook-form).

## Dépendance autorisée

`rand = { version = "0.10", default-features = false, features = ["thread_rng"] }` dans `[dependencies]` de
`src-tauri/Cargo.toml` : c'est **exactement** la version et la fonctionnalité que russh utilise déjà, donc aucune
crate nouvelle dans `Cargo.lock` (vérifie avec `git diff --stat src-tauri/Cargo.lock` : seule la ligne de
dépendance de `tunl` change). `rand::rng()` est le générateur à passer à `PrivateKey::random` et à `encrypt`. Aucune
autre dépendance.

## Contrat — Rust

### `ssh/keygen.rs`

```rust
/// A key pair of `~/.ssh` (or one just created). Only public data: never the private key, never a passphrase.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SshKeyFile {
    /// The private key's file name (`id_ed25519`); the public one is `<name>.pub`.
    pub name: String,
    /// `~/.ssh/<name>`, the form a connection's key path takes.
    pub private_path: String,
    /// `ssh-ed25519`, `ssh-rsa`…: the algorithm of the public key.
    pub algorithm: String,
    /// `SHA256:…`
    pub fingerprint: String,
    pub comment: String,
    /// The public key as one OpenSSH line (`<algorithm> <base64> <comment>`), to copy.
    pub public_key: String,
    /// The private file `<name>` exists next to `<name>.pub`.
    pub has_private: bool,
}

/// 1 to 64 characters among `A-Z a-z 0-9 . _ -`, not starting with `.`, not ending with `.pub`.
pub fn valid_key_name(name: &str) -> bool;

/// Every `<name>.pub` of `dir` holding one OpenSSH public key, sorted by name. A missing folder: none. A file
/// that does not parse, a folder, a link: skipped (never an error).
pub fn list_keys(dir: &Path) -> Vec<SshKeyFile>;

/// Create `<dir>/<name>` (mode 0600) and `<dir>/<name>.pub` (mode 0644), an ed25519 pair. The private key is
/// encrypted (OpenSSH format, bcrypt KDF) when `passphrase` is a non-empty value; `Some("")` counts as none.
/// Returns exactly what `list_keys` would list for it.
pub fn generate_ed25519(
    dir: &Path,
    name: &str,
    comment: &str,
    passphrase: Option<&str>,
) -> AppResult<SshKeyFile>;
```

- Refus, **avant d'écrire quoi que ce soit** : nom invalide → `validation("name", …)` ; `<name>` **ou**
  `<name>.pub` existe déjà → `validation("name", "already exists")` ; commentaire de plus de 255 octets ou avec un
  caractère de contrôle → `validation("comment", …)`.
- Un `dir` absent est créé en `0700` ; un `dir` existant garde son mode (ne pas « réparer » le `~/.ssh` de
  l'utilisateur).
- Les deux fichiers sont créés avec `create_new` (jamais d'écrasement, même en course) et leur mode **à la
  création** (`OpenOptionsExt::mode`), le privé d'abord. Si l'écriture du public échoue, le privé tout juste créé est
  supprimé.
- La clé privée vit dans un `Zeroizing` (ce que renvoie `to_openssh`) ; la phrase de passe n'apparaît dans aucun
  message ni journal (S3, S7, S8). Un `log::info!` peut nommer le fichier créé.

### Commandes (`commands/keys.rs`)

```rust
/// The key pairs of `~/.ssh`. No home directory: none.
#[tauri::command] pub async fn ssh_keys_list() -> AppResult<Vec<SshKeyFile>>;
/// Create an ed25519 pair in `~/.ssh`. The name is checked first (before looking for the home directory).
#[tauri::command] pub async fn ssh_key_generate(
    name: String,
    comment: String,
    passphrase: Option<SecretValue>,
) -> AppResult<SshKeyFile>;
```

- Le dossier : `std::env::home_dir()` + `.ssh` ; pas de dossier personnel → `AppError` de type `Io`.
- Les deux dans `invoke_handler()`, puis `npm run bindings`.

## Contrat — Frontend

- `ipc.ts` : `sshKeysList()`, `sshKeyGenerate(name, comment, passphrase: string | null)` (clés
  `{ name, comment, passphrase }`).
- **Mock** (`src/lib/mock/keys.ts`) : trois clés au départ, dans l'ordre : `deploy_rsa` (`ssh-rsa`, privée présente),
  `id_ed25519` (`ssh-ed25519`, privée présente, commentaire `florian@devbox`), `old_laptop` (`ssh-ed25519`, **sans**
  privée). `ssh_key_generate` applique les mêmes refus que le backend (nom invalide, nom déjà pris), ajoute la clé
  (`ssh-ed25519`, une empreinte `SHA256:` fictive) et garde la liste triée. La phrase de passe n'est jamais gardée.
- `src/features/keys/key-names.ts` :

```ts
/** Mirror of the Rust rule: 1 to 64 of `A-Z a-z 0-9 . _ -`, not starting with `.`, not ending with `.pub`. */
export function isValidKeyName(name: string): boolean;
/** `id_ed25519` if free, else `id_ed25519_2`, `id_ed25519_3`… (the first one not in `taken`). */
export function freeKeyName(taken: readonly string[]): string;
```

- `src/features/keys/store.ts` : `useSshKeys` avec `keys`, `load()` et `generate(name, comment, passphrase)`, qui
  renvoie la `SshKeyFile` créée ou `null` (erreur passée à `notifyError`) et recharge la liste.
- `GenerateKeyDialog.tsx` (`Dialog` intitulé « Générer une clé SSH », `keys.generate.title`) :
  - « Nom du fichier » (`keys.generate.name`), prérempli par `freeKeyName` des noms connus, avec en aide
    `~/.ssh/{{name}}` ; invalide → `keys.generate.nameInvalid` ; déjà pris → `keys.generate.nameTaken` (vérifié
    dans l'UI avant tout appel) ;
  - « Commentaire » (`keys.generate.comment`), facultatif ;
  - « Phrase de passe » et « Confirmer la phrase de passe » (`Input type="password"`), facultatives ; différentes →
    `keys.generate.mismatch` ; vides → l'aide `keys.generate.noPassphrase` s'affiche ;
  - bouton « Générer » (`keys.generate.submit`), occupé pendant l'appel ; succès : le dialogue se ferme, toast
    `keys.generated` (`{{path}}` = `privatePath`), et le parent reçoit la clé (`onGenerated(key)`).
  - Les deux phrases sont effacées de l'état à la fermeture.
- **Paramètres → SSH** : un groupe « Clés SSH » (`settings.ssh.keys`, aide `settings.ssh.keysHelp`) **avant** les
  hôtes connus. `SshKeysList.tsx` : une ligne par clé avec le nom, l'algorithme, l'empreinte (`font-mono`), le
  commentaire, la mention `settings.ssh.publicOnly` pour une clé sans privée, et un bouton icône « Copier la clé
  publique de {{name}} » (`settings.ssh.copyPublic`, toast `clipboard.copied` existant). Sous la liste, « Générer une
  clé… » (`settings.ssh.generate`, `self-start`) ouvre le dialogue. Aucune clé : `settings.ssh.noKeys`.
- **Éditeur → Authentification**, méthode « Clé privée » : à droite du champ « Key path », un bouton « Générer… »
  (`editor.auth.generateKey`) ouvre le même dialogue ; à la réussite, le champ prend `privatePath` (`setValue` avec
  `shouldDirty` et `shouldValidate`).

| Clé | en | fr |
|---|---|---|
| `keys.generate.title` | Generate an SSH key | Générer une clé SSH |
| `keys.generate.name` | File name | Nom du fichier |
| `keys.generate.nameInvalid` | Letters, digits, dot, dash and underscore only. | Lettres, chiffres, point, tiret et tiret bas seulement. |
| `keys.generate.nameTaken` | A file with this name already exists in ~/.ssh. | Un fichier de ce nom existe déjà dans ~/.ssh. |
| `keys.generate.comment` | Comment | Commentaire |
| `keys.generate.passphrase` / `confirm` | Passphrase / Confirm the passphrase | Phrase de passe / Confirmer la phrase de passe |
| `keys.generate.mismatch` | The two passphrases differ. | Les deux phrases de passe diffèrent. |
| `keys.generate.noPassphrase` | Without a passphrase, anyone who can read the file can use the key. | Sans phrase de passe, quiconque lit le fichier peut utiliser la clé. |
| `keys.generate.submit` | Generate | Générer |
| `keys.generated` | Key created: {{path}} | Clé créée : {{path}} |
| `settings.ssh.keys` / `keysHelp` | SSH keys / Key pairs found in ~/.ssh. | Clés SSH / Paires de clés trouvées dans ~/.ssh. |
| `settings.ssh.noKeys` | No key in ~/.ssh yet. | Aucune clé dans ~/.ssh. |
| `settings.ssh.publicOnly` | public key only | clé publique seule |
| `settings.ssh.copyPublic` | Copy the public key of {{name}} | Copier la clé publique de {{name}} |
| `settings.ssh.generate` | Generate a key… | Générer une clé… |
| `editor.auth.generateKey` | Generate… | Générer… |

## Pièges

- Ne jamais lire ni renvoyer la clé **privée** au frontend : `SshKeyFile` ne porte que des données publiques (S2).
- `create_new` + mode à la création, pas `fs::write` puis `set_permissions` : entre les deux, la clé serait lisible.
- Le dialogue est ouvert **par-dessus** l'éditeur (un `Sheet`) : un second `Dialog`, pas un remplacement ; fermer le
  dialogue laisse l'éditeur ouvert avec ses valeurs.
- `SshSection.tsx` et `AuthTab.tsx` restent courts : la liste et le dialogue dans `src/features/keys/`.

## Tests du contrat

### `src-tauri/src/ssh/keygen_tests.rs` (nouveau ; `#[cfg(test)] mod keygen_tests;` dans `ssh/mod.rs`)

```rust
//! T62: an ed25519 pair is written privately, encrypted on request, listed, and never over an existing file.
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use russh::keys::{HashAlg, PrivateKey, PublicKey};

use super::keygen::{generate_ed25519, list_keys, valid_key_name};
use crate::error::ErrorKind;

fn mode(path: &Path) -> u32 {
    std::fs::metadata(path).unwrap().permissions().mode() & 0o777
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap()
}

#[test]
fn a_new_pair_is_private_and_listed() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".ssh");
    let key = generate_ed25519(&dir, "id_ed25519", "me@laptop", None).unwrap();

    assert_eq!(mode(&dir), 0o700, "a missing ~/.ssh is created private");
    assert_eq!(mode(&dir.join("id_ed25519")), 0o600);
    assert_eq!(mode(&dir.join("id_ed25519.pub")), 0o644);
    assert_eq!(key.name, "id_ed25519");
    assert_eq!(key.private_path, "~/.ssh/id_ed25519");
    assert_eq!(key.algorithm, "ssh-ed25519");
    assert_eq!(key.comment, "me@laptop");
    assert!(key.has_private);

    let public = read(&dir.join("id_ed25519.pub"));
    assert!(public.starts_with("ssh-ed25519 "));
    assert!(public.trim_end().ends_with(" me@laptop"));
    assert_eq!(key.public_key, public.trim_end());
    let private = PrivateKey::from_openssh(read(&dir.join("id_ed25519"))).unwrap();
    assert!(!private.is_encrypted());
    assert_eq!(private.fingerprint(HashAlg::Sha256).to_string(), key.fingerprint);
    assert_eq!(
        PublicKey::from_openssh(&public)
            .unwrap()
            .fingerprint(HashAlg::Sha256)
            .to_string(),
        key.fingerprint
    );
    assert_eq!(list_keys(&dir), vec![key]);
}

#[test]
fn a_passphrase_encrypts_the_private_key() {
    let dir = tempfile::tempdir().unwrap();
    let key = generate_ed25519(dir.path(), "work", "", Some("correct horse")).unwrap();
    let private = PrivateKey::from_openssh(read(&dir.path().join("work"))).unwrap();
    assert!(private.is_encrypted());
    assert!(private.decrypt("wrong").is_err());
    let open = private.decrypt("correct horse").unwrap();
    assert_eq!(open.fingerprint(HashAlg::Sha256).to_string(), key.fingerprint);

    generate_ed25519(dir.path(), "plain", "", Some("")).unwrap();
    let plain = PrivateKey::from_openssh(read(&dir.path().join("plain"))).unwrap();
    assert!(!plain.is_encrypted(), "an empty passphrase is no passphrase");
}

#[test]
fn an_existing_file_is_never_overwritten() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o755)).unwrap();
    std::fs::write(dir.path().join("id_ed25519"), "mine").unwrap();
    let error = generate_ed25519(dir.path(), "id_ed25519", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert_eq!(read(&dir.path().join("id_ed25519")), "mine");
    assert!(!dir.path().join("id_ed25519.pub").exists());

    std::fs::write(dir.path().join("other.pub"), "theirs").unwrap();
    let error = generate_ed25519(dir.path(), "other", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert!(!dir.path().join("other").exists());
    assert_eq!(read(&dir.path().join("other.pub")), "theirs");
    assert_eq!(mode(dir.path()), 0o755, "an existing folder keeps its mode");
}

#[test]
fn bad_names_and_comments_are_refused_before_anything_is_written() {
    let long = "k".repeat(65);
    for name in ["", ".hidden", "../evil", "a/b", "key.pub", "with space", long.as_str()] {
        assert!(!valid_key_name(name), "{name:?}");
    }
    for name in ["id_ed25519", "work-2026.key", "a"] {
        assert!(valid_key_name(name), "{name:?}");
    }

    let dir = tempfile::tempdir().unwrap();
    let error = generate_ed25519(dir.path(), "../evil", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    let error = generate_ed25519(dir.path(), "ok", "line\nbreak", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert!(
        std::fs::read_dir(dir.path()).unwrap().next().is_none(),
        "nothing written"
    );
}

#[test]
fn the_list_skips_what_is_not_a_public_key() {
    let dir = tempfile::tempdir().unwrap();
    assert!(list_keys(&dir.path().join("missing")).is_empty());

    let b = generate_ed25519(dir.path(), "b", "", None).unwrap();
    generate_ed25519(dir.path(), "a", "", None).unwrap();
    std::fs::remove_file(dir.path().join("a")).unwrap();
    std::fs::write(dir.path().join("junk.pub"), "not a key").unwrap();
    std::fs::write(dir.path().join("config"), "Host *").unwrap();

    let listed = list_keys(dir.path());
    let names: Vec<&str> = listed.iter().map(|key| key.name.as_str()).collect();
    assert_eq!(names, ["a", "b"]);
    assert!(!listed[0].has_private, "a public key alone is listed");
    assert_eq!(listed[1], b);
}
```

### `src-tauri/src/commands/ipc_keys_tests.rs` (nouveau)

```rust
//! `ssh_keys_list` and `ssh_key_generate` (T62) through Tauri's real IPC layer, with the keys sent by `ipc.ts`.
//! A bad name is refused before the home directory is touched, so this test writes nothing.
use serde_json::json;

use super::ipc_tests::{invoke, mock_app, ok};

#[test]
fn the_key_commands_accept_the_arguments_sent_by_ipc_ts() {
    let dir = tempfile::tempdir().unwrap();
    let (_app, webview) = mock_app(dir.path());

    assert!(ok(&webview, "ssh_keys_list", json!({})).is_array());
    let error = invoke(
        &webview,
        "ssh_key_generate",
        json!({ "name": "../evil", "comment": "", "passphrase": null }),
    )
    .unwrap_err();
    assert_eq!(error["kind"], "validation", "{error}");
    let error = invoke(
        &webview,
        "ssh_key_generate",
        json!({ "name": "../evil", "comment": "", "passphrase": "secret" }),
    )
    .unwrap_err();
    assert_eq!(error["kind"], "validation", "{error}");
    assert!(!error.to_string().contains("secret"));
}
```

### `src/features/keys/key-names.test.ts`

```ts
// T62: the key file name rule, mirrored from Rust, and the first free default name.
import { describe, expect, test } from "vitest";
import { freeKeyName, isValidKeyName } from "./key-names";

describe("key file names", () => {
  test("the same rule as the backend", () => {
    for (const name of ["", ".hidden", "../evil", "a/b", "key.pub", "with space", "k".repeat(65)]) {
      expect(isValidKeyName(name), name).toBe(false);
    }
    for (const name of ["id_ed25519", "work-2026.key", "a"]) {
      expect(isValidKeyName(name), name).toBe(true);
    }
  });

  test("the default name is the first one free", () => {
    expect(freeKeyName([])).toBe("id_ed25519");
    expect(freeKeyName(["deploy_rsa", "id_ed25519"])).toBe("id_ed25519_2");
    expect(freeKeyName(["id_ed25519", "id_ed25519_2", "id_ed25519_4"])).toBe("id_ed25519_3");
  });
});
```

### `e2e/ssh-keys.spec.ts`

```ts
// T62: SSH keys are listed in Settings › SSH and generated from there or from the editor.
// Mock: deploy_rsa, id_ed25519 (florian@devbox) and old_laptop (public key only) in ~/.ssh.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

function settings(page: Page) {
  return page.getByRole("region", { name: "Settings", exact: true });
}

function generator(page: Page) {
  return page.getByRole("dialog", { name: "Generate an SSH key" });
}

async function openSsh(page: Page) {
  await page.keyboard.press("Control+,");
  await settings(page)
    .getByRole("navigation")
    .getByRole("button", { name: "SSH", exact: true })
    .click();
}

test("Settings list the keys of ~/.ssh", async ({ page }) => {
  await openSsh(page);
  await expect(settings(page).getByText("id_ed25519", { exact: true })).toBeVisible();
  await expect(settings(page).getByText("florian@devbox")).toBeVisible();
  await expect(settings(page).getByText("public key only")).toHaveCount(1);
  await expect(
    settings(page).getByRole("button", { name: "Copy the public key of deploy_rsa" }),
  ).toBeVisible();
  await expectSaneUi(page);
});

test("a key is generated with a free default name and a confirmed passphrase", async ({
  page,
}) => {
  await openSsh(page);
  await settings(page).getByRole("button", { name: "Generate a key…" }).click();
  const dialog = generator(page);
  await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("id_ed25519_2");
  await expect(dialog.getByText("anyone who can read the file can use the key")).toBeVisible();
  await expectSaneUi(page);

  await dialog.getByRole("textbox", { name: "File name" }).fill("id_ed25519");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog.getByText("A file with this name already exists in ~/.ssh.")).toBeVisible();

  await dialog.getByRole("textbox", { name: "File name" }).fill("work");
  await dialog.getByLabel("Passphrase", { exact: true }).fill("one");
  await dialog.getByLabel("Confirm the passphrase", { exact: true }).fill("two");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog.getByText("The two passphrases differ.")).toBeVisible();

  await dialog.getByLabel("Confirm the passphrase", { exact: true }).fill("one");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Key created: ~/.ssh/work")).toBeVisible();
  await expect(settings(page).getByText("work", { exact: true })).toBeVisible();
});

test("the editor generates a key and fills its path", async ({ page }) => {
  await page.keyboard.press("Control+Shift+N");
  const editor = page.getByRole("dialog");
  await editor.getByRole("tab", { name: "Authentication" }).click();
  await editor.getByRole("radio", { name: "Private key", exact: true }).click();
  await editor.getByRole("button", { name: "Generate…" }).click();

  const dialog = generator(page);
  await dialog.getByRole("textbox", { name: "File name" }).fill("lab");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Key path", { exact: true })).toHaveValue("~/.ssh/lab");
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T62`.
2. `Cargo.toml`, `ssh/keygen.rs`, commandes, `lib.rs` : `cd src-tauri && cargo test --lib keygen commands`, puis
   `npm run bindings`. Contrôle : `git diff --stat src-tauri/Cargo.lock`.
3. `ipc.ts`, mock, `key-names.ts`, `store.ts` : `npm run typecheck`, `npx vitest run src/features/keys src/lib`.
4. Dialogue, liste, `SshSection.tsx`, `AuthTab.tsx`, textes :
   `npx playwright test e2e/ssh-keys.spec.ts e2e/editor.spec.ts e2e/settings-ssh-sftp-rdp.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, ligne « Generate SSH keys » dans le tableau du `README.md`,
   commit `feat: generate ed25519 key pairs from Settings and the editor (T62)`.

## Critères d'acceptation

- [ ] `npm run review` passe, et `node scripts/contract-tests.mjs T62 --check` affiche `OK` partout.
- [ ] `git diff main --stat -- src-tauri/Cargo.lock` : aucune crate ajoutée (seule la liste de dépendances de `tunl`).
- [ ] `grep -rn "private_key\|privateKey" src/bindings/SshKeyFile.ts` ne trouve rien (aucune donnée privée exposée).
- [ ] Aucune nouvelle exception `project-rules: allow`.
- [ ] Paramètres → SSH : chaque clé tient sur deux lignes au plus, l'empreinte en police fixe, le bouton de copie
  aligné à droite (à l'écran).
- [ ] Le dialogue de génération ouvert depuis l'éditeur passe au-dessus de la feuille, sans la fermer (à l'écran).

## À regarder par Florian

`npm run tauri dev` : génère une clé avec phrase de passe, puis `ls -l ~/.ssh/<nom>*` (`-rw-------` et
`-rw-r--r--`) et `ssh-keygen -y -f ~/.ssh/<nom>` (demande la phrase, affiche la clé publique). Génère une clé du même
nom : refusée, le fichier existant est intact.
