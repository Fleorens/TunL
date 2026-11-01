# T62b — Clés SSH : installer la clé publique sur un serveur

| | |
|---|---|
| **Jalon** | M10 — Nouvelles fonctions (lot 9) |
| **Dépend de** | T62 |
| **Lire avant** | `docs/10-fonctions-a-venir.md` § « Clés SSH » ; `docs/06-securite.md` S2, S7, S8, S11 ; `docs/04-ecrans.md` § 8 (menus contextuels), § 9 (prompts) ; `docs/01-architecture.md` § 5 (pipeline), § 7 (prompts) |
| **Livrable** | `src-tauri/src/sftp/authorized_keys.rs` (nouveau, `pub mod authorized_keys;` dans `sftp/mod.rs` : le test d'intégration l'importe), `commands/sftp.rs` (`sftp_install_key`), `lib.rs`, bindings ; `src/lib/ipc.ts`, `src/lib/mock/sftp.ts`, `src/features/keys/install-key.ts` (nouveau), `src/features/keys/InstallKeyDialog.tsx` (nouveau), `shell/sidebar/ConnectionContextMenu.tsx`, `en.json` / `fr.json` ; `src-tauri/src/sftp/authorized_keys_tests.rs`, `src-tauri/tests/ssh_key_install.rs`, `src-tauri/src/commands/ipc_key_install_tests.rs`, `src/features/keys/install-key.test.ts`, `e2e/install-key.spec.ts` |

## Pourquoi

Une clé générée (T62) ne sert à rien tant qu'elle n'est pas dans `~/.ssh/authorized_keys` du serveur. TunL le fait
comme `ssh-copy-id`, par une courte session SFTP qui passe par la même connexion (bastions, prompts) qu'un onglet.

## À réutiliser (ne pas réécrire)

- `ops::realpath`, `ops::mkdir`, `ops::chmod`, `ops::map_sftp_error` (`sftp/ops.rs`) ; `state.sftp.get(session_id)`.
- `valid_key_name`, `useSshKeys`, `SshKeyFile` (T62).
- `ipc.sftpOpen(runId, target, onEvent)` et `ipc.sessionClose(runId)` : une session SFTP sans onglet. Ses questions
  (clé d'hôte, mot de passe) passent par `PromptHost`, qui ne dépend d'aucun onglet.
- `useConnections().update(id, input)` et `toInput(connection)` (`to-input.ts`) pour changer l'authentification.
- `describeError` (`lib/errors.ts`) ; le sous-menu « Ouvrir en SFTP » de `ConnectionContextMenu.tsx`, réservé au SSH.

## Contrat — Rust

### `sftp/authorized_keys.rs`

```rust
/// The outcome of an install: the key was appended, or a line already held it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum KeyInstall {
    Added,
    AlreadyPresent,
}

/// Read the public key the UI chose. `public_key_path` must be exactly `~/.ssh/<name>.pub` with
/// `valid_key_name(<name>)`, else `validation("publicKeyPath", …)`; read from `ssh_dir`. A missing file:
/// `not_found`; a file that is not one OpenSSH public key: `validation("publicKeyPath", …)`. The message never
/// quotes the file (S7).
pub fn read_public_key(ssh_dir: &Path, public_key_path: &str) -> AppResult<PublicKey>;

/// What to append to an `authorized_keys` holding `existing`, or `None` when a line already holds `key`: two
/// consecutive words of the line are its algorithm and its base64 data (options before, comment after: ignored).
/// Blank lines and lines starting with `#` (after spaces) never count. The text is `key.to_openssh()` and `\n`,
/// preceded by `\n` when `existing` is not empty and does not end with one.
pub fn key_to_append(existing: &str, key: &PublicKey) -> AppResult<Option<String>>;

/// Install `key` in `<home>/.ssh/authorized_keys`, like `ssh-copy-id`: `.ssh` created then set to 0700 when it is
/// missing, the file created then set to 0600 when it is missing. An existing folder or file keeps its mode.
/// The text of `key_to_append` is written **at the end** (append): an existing line is never rewritten.
pub async fn install_public_key(sftp: &SftpSession, home: &str, key: &PublicKey) -> AppResult<KeyInstall>;
```

- `.ssh` ou `authorized_keys` qui existe mais n'est pas du bon type (un fichier à la place du dossier, un dossier à
  la place du fichier) : `validation`, rien n'est écrit. Un lien symbolique est suivi (comme `ssh-copy-id`).

### Commande

```rust
/// Install a public key of `~/.ssh` on the server of a connected SFTP session (T62b): the session is looked up
/// first (`not_found`), then the key is read, then the remote home is `realpath(".")`.
#[tauri::command]
pub async fn sftp_install_key(
    state: State<'_, AppState>,
    session_id: Uuid,
    public_key_path: String,
) -> AppResult<KeyInstall>;
```

- Le dossier local : `std::env::home_dir()` + `.ssh`. Un `log::info!` nomme l'hôte et le résultat, jamais la clé.
- Dans `invoke_handler()`, puis `npm run bindings`.

## Contrat — Frontend

### `install-key.ts`

```ts
/** Install a public key on a saved SSH connection through a short SFTP session with no tab: open it, wait for
 *  `connected`, call `sftpInstallKey`, and **always** close it (`sessionClose`), whatever happens. An `error` event
 *  rejects with its `AppError`. An abort (the dialog closed) closes the session and rejects with a `cancelled`
 *  `AppError`. */
export function installKey(
  connectionId: string,
  publicKeyPath: string,
  signal?: AbortSignal,
): Promise<KeyInstall>;

/** Whether the dialog offers "Use this key for …": an SSH connection whose authentication is not already this key
 *  (`method: "key"` with `path === key.privatePath`), and a key whose private part exists. */
export function canUseKey(connection: Connection, key: SshKeyFile): boolean;
```

### Menu et dialogue

- `ConnectionContextMenu.tsx` : sur une connexion **SSH** seulement, après « Ouvrir en SFTP », « Installer une clé
  publique… » (`connectionMenu.installKey`) ouvre `InstallKeyDialog`.
- `InstallKeyDialog.tsx` (titre `keys.install.title`, « Installer une clé publique sur {{name}} ») :
  - un `Select` « Clé » (`keys.install.key`) avec les clés de `useSshKeys` (nom et empreinte) ; choix par défaut :
    `id_ed25519` s'il existe, sinon la première ; aucune clé : le texte `keys.install.noKey` et un bouton « Générer une
    clé… » qui ouvre `GenerateKeyDialog` (T62) ;
  - « Installer » (`keys.install.submit`) : pendant l'installation, un `Spinner` et `keys.install.connecting` ; le
    bouton reste occupé ;
  - réussite : `keys.install.added` ou `keys.install.present` ; puis, si `canUseKey`, un bouton « Utiliser cette clé
    pour {{name}} » (`keys.install.useKey`) qui passe l'authentification de la connexion à
    `{ method: "key", path: privatePath }` (le reste de la connexion inchangé), ferme le dialogue et affiche le toast
    `keys.install.switched` ;
  - échec : le titre et la description de `describeError` dans le dialogue (pas de toast), « Installer » redevient
    disponible ;
  - fermer le dialogue pendant l'installation l'annule (`AbortController`).
- **Mock** : `sftp_install_key` refuse une session inconnue (`notFound`) et un chemin qui n'est pas `~/.ssh/<nom>.pub`
  d'une clé connue du mock (`validation`) ; il renvoie `added` la première fois pour un couple (hôte, clé), puis
  `alreadyPresent`. `resetMockSftp()` oublie ces couples.

| Clé | en | fr |
|---|---|---|
| `connectionMenu.installKey` | Install a public key… | Installer une clé publique… |
| `keys.install.title` | Install a public key on {{name}} | Installer une clé publique sur {{name}} |
| `keys.install.key` | Key | Clé |
| `keys.install.noKey` | No key in ~/.ssh yet. | Aucune clé dans ~/.ssh. |
| `keys.install.submit` | Install | Installer |
| `keys.install.connecting` | Connecting to {{name}}… | Connexion à {{name}}… |
| `keys.install.added` | Key added to ~/.ssh/authorized_keys on {{name}}. | Clé ajoutée à ~/.ssh/authorized_keys sur {{name}}. |
| `keys.install.present` | This key was already on {{name}}. | Cette clé était déjà sur {{name}}. |
| `keys.install.useKey` | Use this key for {{name}} | Utiliser cette clé pour {{name}} |
| `keys.install.switched` | {{name}} now signs in with {{path}}. | {{name}} se connecte maintenant avec {{path}}. |

## Pièges

- La ligne écrite vient de `key.to_openssh()`, **jamais** du texte du fichier local : un `.pub` trafiqué
  (`command="…" ssh-ed25519 …`, plusieurs lignes) ne peut rien glisser sur le serveur.
- Écrire **en fin de fichier** (ouverture en ajout) : ne jamais relire, modifier puis réécrire tout le fichier, une
  écriture coupée perdrait les clés existantes.
- Le mode se fixe par `chmod` **après** la création : le `umask` du serveur ne doit pas décider.
- `installKey` ferme la session dans un `finally` : une session oubliée resterait ouverte côté backend.
- Le sélecteur de clés : `keys` brut, dérivé avec `useMemo`.

## Tests du contrat

### `src-tauri/src/sftp/authorized_keys_tests.rs` (nouveau ; `#[cfg(test)] mod authorized_keys_tests;` dans `sftp/mod.rs`)

```rust
//! T62b: the key line to append to `authorized_keys`, and the only public keys TunL agrees to read.
use russh::keys::PublicKey;

use super::authorized_keys::{key_to_append, read_public_key};
use crate::error::ErrorKind;

const MINE: &str = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo me@laptop";
const DATA: &str = "AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo";
const OTHER: &str = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAII+hYGyn7p6Kvd8w4z/wg4P8Z1unOVnqK5tWkomtel4t other@box";

fn mine() -> PublicKey {
    PublicKey::from_openssh(MINE).unwrap()
}

#[test]
fn a_new_key_goes_on_its_own_line() {
    assert_eq!(key_to_append("", &mine()).unwrap(), Some(format!("{MINE}\n")));
    assert_eq!(
        key_to_append(&format!("{OTHER}\n"), &mine()).unwrap(),
        Some(format!("{MINE}\n"))
    );
    assert_eq!(
        key_to_append(OTHER, &mine()).unwrap(),
        Some(format!("\n{MINE}\n")),
        "a file without a final line break gets one first"
    );
}

#[test]
fn the_same_key_is_found_whatever_its_options_or_comment() {
    for existing in [
        format!("{MINE}\n"),
        format!("{OTHER}\nssh-ed25519 {DATA} renamed@elsewhere\n"),
        format!("from=\"10.0.0.0/8\",no-pty ssh-ed25519 {DATA}\n"),
        format!("command=\"echo hi\" ssh-ed25519 {DATA} x\n"),
        format!("\n   ssh-ed25519 {DATA}"),
    ] {
        assert_eq!(key_to_append(&existing, &mine()).unwrap(), None, "{existing:?}");
    }
    assert_eq!(
        key_to_append(&format!("# {MINE}\n"), &mine()).unwrap(),
        Some(format!("{MINE}\n")),
        "a commented-out line does not count"
    );
}

#[test]
fn only_a_public_key_of_the_ssh_folder_is_read() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("id_ed25519.pub"), format!("{MINE}\n")).unwrap();
    std::fs::write(dir.path().join("id_ed25519"), "PRIVATE KEY BYTES").unwrap();
    std::fs::write(dir.path().join("junk.pub"), "PRIVATE KEY BYTES").unwrap();
    assert_eq!(
        read_public_key(dir.path(), "~/.ssh/id_ed25519.pub").unwrap(),
        mine()
    );

    for path in [
        "~/.ssh/id_ed25519",
        "~/.ssh/../.ssh/id_ed25519.pub",
        "/etc/ssh/ssh_host_ed25519_key.pub",
        "id_ed25519.pub",
        "~/.ssh/junk.pub",
    ] {
        let error = read_public_key(dir.path(), path).unwrap_err();
        assert_eq!(error.kind, ErrorKind::Validation, "{path}");
        assert!(!error.message.contains("PRIVATE"), "{}", error.message);
    }
    let error = read_public_key(dir.path(), "~/.ssh/missing.pub").unwrap_err();
    assert_eq!(error.kind, ErrorKind::NotFound);
}
```

### `src-tauri/tests/ssh_key_install.rs` (nouveau)

```rust
//! T62b against the podman target: a public key is installed like `ssh-copy-id`, once, in a private folder,
//! without touching the lines or modes already there. A fresh remote folder plays the home. `npm run test:ssh`.
#![cfg(feature = "test-env")]

mod support;

use std::sync::Arc;
use std::time::Duration;

use russh::keys::PublicKey;
use russh_sftp::client::SftpSession;
use support::{TestEnv, context, respond};
use tokio::io::AsyncWriteExt;
use tokio_util::sync::CancellationToken;
use tunl_lib::prompts::PromptBroker;
use tunl_lib::secrets::{SecretKind, SecretStore, SecretValue};
use tunl_lib::sessions::{SessionEvent, SessionSink};
use tunl_lib::sftp::authorized_keys::{KeyInstall, install_public_key};
use tunl_lib::sftp::ops;
use tunl_lib::sftp::session::open_sftp;
use tunl_lib::ssh::auth::AuthPlan;
use tunl_lib::ssh::link::{SshLink, establish};
use tunl_lib::ssh::session::SshTarget;
use uuid::Uuid;

const MINE: &str = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo me@laptop";
const OTHER: &str = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAII+hYGyn7p6Kvd8w4z/wg4P8Z1unOVnqK5tWkomtel4t other@box";

struct Quiet;

impl SessionSink for Quiet {
    fn event(&self, _event: SessionEvent) {}
    fn output(&self, _bytes: Vec<u8>) {}
}

/// A link to the target, its SFTP session, and a fresh remote folder to play the home.
async fn sftp(env: &TestEnv, dir: &std::path::Path) -> (SshLink, SftpSession, String) {
    let target = SshTarget {
        connection_id: Some(Uuid::new_v4()),
        connection_name: "target".into(),
        host: env.host("target"),
        port: env.port("target"),
        username: env.user(),
        plan: AuthPlan::Password,
        connect_timeout: Duration::from_secs(5),
        keepalive_secs: 15,
        jump_hosts: Vec::new(),
    };
    let secrets = SecretStore::memory();
    secrets
        .set(
            target.connection_id.unwrap(),
            "target",
            SecretKind::Password,
            &SecretValue::new(env.password()),
        )
        .await
        .unwrap();
    let broker = Arc::new(PromptBroker::new());
    respond(&broker, vec![]);
    let ctx = context(env, dir, broker, secrets);
    let link = establish(
        &ctx,
        &target,
        Uuid::new_v4(),
        CancellationToken::new(),
        &Quiet,
    )
    .await
    .expect("a link to the target");
    let sftp = open_sftp(&link.target).await.unwrap();
    let home = format!("/tmp/tunl-keys-{}", Uuid::new_v4());
    ops::mkdir(&sftp, &home).await.unwrap();
    (link, sftp, home)
}

async fn mode(sftp: &SftpSession, path: &str) -> u32 {
    sftp.metadata(path.to_string())
        .await
        .unwrap()
        .permissions
        .unwrap()
        & 0o777
}

#[tokio::test]
async fn a_key_is_installed_once_in_a_private_folder() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, home) = sftp(&env, dir.path()).await;
    let key = PublicKey::from_openssh(MINE).unwrap();
    let folder = format!("{home}/.ssh");
    let file = format!("{folder}/authorized_keys");

    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::Added
    );
    assert_eq!(mode(&sftp, &folder).await, 0o700);
    assert_eq!(mode(&sftp, &file).await, 0o600);
    assert_eq!(
        sftp.read(file.clone()).await.unwrap(),
        format!("{MINE}\n").into_bytes()
    );

    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::AlreadyPresent
    );
    assert_eq!(
        sftp.read(file).await.unwrap(),
        format!("{MINE}\n").into_bytes()
    );
    ops::remove(&sftp, &home).await.unwrap();
    link.disconnect().await;
}

#[tokio::test]
async fn the_lines_and_modes_already_there_are_kept() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, home) = sftp(&env, dir.path()).await;
    let folder = format!("{home}/.ssh");
    let file = format!("{folder}/authorized_keys");
    ops::mkdir(&sftp, &folder).await.unwrap();
    ops::chmod(&sftp, &folder, 0o750).await.unwrap();
    let mut existing = sftp.create(file.clone()).await.unwrap();
    existing.write_all(OTHER.as_bytes()).await.unwrap();
    existing.shutdown().await.unwrap();
    ops::chmod(&sftp, &file, 0o640).await.unwrap();

    let key = PublicKey::from_openssh(MINE).unwrap();
    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::Added
    );
    assert_eq!(
        sftp.read(file.clone()).await.unwrap(),
        format!("{OTHER}\n{MINE}\n").into_bytes()
    );
    assert_eq!(mode(&sftp, &folder).await, 0o750, "an existing folder keeps its mode");
    assert_eq!(mode(&sftp, &file).await, 0o640, "an existing file keeps its mode");
    ops::remove(&sftp, &home).await.unwrap();
    link.disconnect().await;
}
```

### `src-tauri/src/commands/ipc_key_install_tests.rs` (nouveau)

```rust
//! `sftp_install_key` (T62b) through Tauri's real IPC layer, with the keys sent by `ipc.ts`.
use serde_json::json;

use super::ipc_tests::{invoke, mock_app};

#[test]
fn the_install_command_accepts_the_arguments_sent_by_ipc_ts() {
    let dir = tempfile::tempdir().unwrap();
    let (_app, webview) = mock_app(dir.path());
    let error = invoke(
        &webview,
        "sftp_install_key",
        json!({
            "sessionId": "5b6f2d3e-0000-4000-8000-000000000062",
            "publicKeyPath": "~/.ssh/id_ed25519.pub"
        }),
    )
    .unwrap_err();
    assert_eq!(error["kind"], "notFound", "{error}");
}
```

### `src/features/keys/install-key.test.ts`

```ts
// T62b: the install runs over a short SFTP session that is always closed, and the switch to the key is offered
// only when it changes something.
import { afterEach, describe, expect, test, vi } from "vitest";
import type { SessionEvent } from "@/bindings/SessionEvent";
import type { SshKeyFile } from "@/bindings/SshKeyFile";
import { ipc } from "@/lib/ipc";
import { MOCK_CONNECTIONS, MOCK_IDS } from "@/lib/mock/data";
import { canUseKey, installKey } from "./install-key";

afterEach(() => {
  vi.restoreAllMocks();
});

const PATH = "~/.ssh/id_ed25519.pub";

function backend(events: SessionEvent[]) {
  const open = vi
    .spyOn(ipc, "sftpOpen")
    .mockImplementation(async (_runId, _target, onEvent) => {
      for (const event of events) onEvent(event);
    });
  const close = vi.spyOn(ipc, "sessionClose").mockResolvedValue(undefined);
  return { open, close };
}

describe("installing a key", () => {
  test("once connected, the key is installed and the session closed", async () => {
    const { open, close } = backend([{ type: "connected" }]);
    const install = vi.spyOn(ipc, "sftpInstallKey").mockResolvedValue("added");

    await expect(installKey(MOCK_IDS.nas, PATH)).resolves.toBe("added");
    const runId = open.mock.calls[0][0];
    expect(open.mock.calls[0][1]).toEqual({ type: "saved", connectionId: MOCK_IDS.nas });
    expect(install).toHaveBeenCalledWith(runId, PATH);
    expect(close).toHaveBeenCalledWith(runId);
  });

  test("a failed connection rejects with its error, and the session is still closed", async () => {
    const refused = { kind: "auth", message: "refused", detail: null } as const;
    const { open, close } = backend([{ type: "error", error: refused }]);
    const install = vi.spyOn(ipc, "sftpInstallKey");

    await expect(installKey(MOCK_IDS.nas, PATH)).rejects.toMatchObject({ kind: "auth" });
    expect(install).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });

  test("a failed install still closes the session", async () => {
    const { open, close } = backend([{ type: "connected" }]);
    vi.spyOn(ipc, "sftpInstallKey").mockRejectedValue({
      kind: "sftp",
      message: "permission denied",
      detail: null,
    });

    await expect(installKey(MOCK_IDS.nas, PATH)).rejects.toMatchObject({ kind: "sftp" });
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });

  test("closing the dialog while connecting cancels and closes the session", async () => {
    const { open, close } = backend([]);
    const abort = new AbortController();
    const done = installKey(MOCK_IDS.nas, PATH, abort.signal);
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    abort.abort();

    await expect(done).rejects.toMatchObject({ kind: "cancelled" });
    expect(close).toHaveBeenCalledWith(open.mock.calls[0][0]);
  });
});

describe("offering to use the key", () => {
  const key: SshKeyFile = {
    name: "id_ed25519",
    privatePath: "~/.ssh/id_ed25519",
    algorithm: "ssh-ed25519",
    fingerprint: "SHA256:mock",
    comment: "",
    publicKey: "ssh-ed25519 AAAA",
    hasPrivate: true,
  };
  const named = (name: string) => {
    const found = MOCK_CONNECTIONS.find((c) => c.name === name);
    if (!found) throw new Error(name);
    return found;
  };

  test("only when it changes the connection, and only with the private part", () => {
    // nas signs in with the agent; db-prod already with ~/.ssh/id_ed25519.
    expect(canUseKey(named("nas"), key)).toBe(true);
    expect(canUseKey(named("db-prod"), key)).toBe(false);
    expect(canUseKey(named("nas"), { ...key, hasPrivate: false })).toBe(false);
    expect(canUseKey(named("ad-01"), key)).toBe(false);
  });
});
```

### `e2e/install-key.spec.ts`

```ts
// T62b: a public key is installed from the connection menu, once, then the connection can switch to it.
// Mock: nas signs in with the agent; the keys of T62's mock; the first install of a key on a host adds it.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function menuOf(page: Page, name: string) {
  await page
    .getByRole("complementary")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .click({ button: "right" });
  return page.getByRole("menu");
}

test("a key is installed once, then the connection switches to it", async ({ page }) => {
  await (await menuOf(page, "nas")).getByRole("menuitem", { name: "Install a public key…" }).click();
  const dialog = page.getByRole("dialog", { name: "Install a public key on nas" });
  await expect(dialog.getByRole("combobox", { name: "Key" })).toContainText("id_ed25519");
  await expectSaneUi(page);

  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("Key added to ~/.ssh/authorized_keys on nas.");
  await dialog.getByRole("button", { name: "Use this key for nas" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("nas now signs in with ~/.ssh/id_ed25519.")).toBeVisible();

  await (await menuOf(page, "nas")).getByRole("menuitem", { name: "Install a public key…" }).click();
  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("This key was already on nas.");
  await expect(dialog.getByRole("button", { name: "Use this key for nas" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await (await menuOf(page, "nas")).getByRole("menuitem", { name: "Edit" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("tab", { name: "Authentication" }).click();
  await expect(editor.getByRole("radio", { name: "Private key", exact: true })).toBeChecked();
  await expect(editor.getByLabel("Key path", { exact: true })).toHaveValue("~/.ssh/id_ed25519");
});

test("a public key alone can be installed, but not used", async ({ page }) => {
  await (await menuOf(page, "pi-hole"))
    .getByRole("menuitem", { name: "Install a public key…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Install a public key on pi-hole" });
  await dialog.getByRole("combobox", { name: "Key" }).click();
  await page.getByRole("option", { name: /old_laptop/ }).click();
  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("Key added to ~/.ssh/authorized_keys on pi-hole.");
  await expect(dialog.getByRole("button", { name: /^Use this key/ })).toHaveCount(0);
});

test("the menu offers it on SSH connections only", async ({ page }) => {
  const menu = await menuOf(page, "ad-01");
  await expect(menu.getByRole("menuitem", { name: "Connect" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Install a public key…" })).toHaveCount(0);
});
```

## Étapes

1. Les tests : `node scripts/contract-tests.mjs T62b`.
2. `sftp/authorized_keys.rs`, la commande, `lib.rs` : `cd src-tauri && cargo test --lib authorized_keys commands`,
   puis `npm run bindings`, puis `npm run test:ssh`.
3. `ipc.ts`, mock, `install-key.ts` : `npm run typecheck`, `npx vitest run src/features/keys src/lib`.
4. Dialogue, menu, textes : `npx playwright test e2e/install-key.spec.ts e2e/connections.spec.ts`.
5. `npm run format`, `npm run review`, cases, statut, ligne « Install a public key on a server » dans le tableau du
   `README.md`, commit `feat: install a public key on a server over SFTP, then switch the connection to it (T62b)`.

## Critères d'acceptation

- [x] `npm run review` passe (dont `npm run test:ssh`), et `node scripts/contract-tests.mjs T62b --check` affiche `OK`
  partout.
- [x] Aucune nouvelle exception `project-rules: allow`.
- [ ] Le dialogue d'installation : la liste des clés montre le nom et une empreinte tronquée, sans déborder (à
  l'écran).

## À regarder par Florian

`npm run tauri dev` : sur un serveur où tu entres par mot de passe, « Installer une clé publique… », mot de passe
demandé une fois, puis « Utiliser cette clé ». La connexion suivante ne demande plus de mot de passe (ou seulement la
phrase de passe de la clé). Côté serveur : `ls -ld ~/.ssh ~/.ssh/authorized_keys` (`drwx------`, `-rw-------` si
TunL les a créés) et une seule ligne pour la clé, même après une deuxième installation.
