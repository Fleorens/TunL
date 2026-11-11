# T67 — SFTP folder upload: every file keeps its name, no listing per file

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T66 |
| **Read first** | `docs/01-architecture.md` §6 (transfers); `tasks/T56-sftp-envoi-dossier.md` § « Contrat » and § « Pièges » |
| **Deliverable** | `src-tauri/src/sftp/tree_upload.rs`; `src-tauri/tests/ssh_upload_tree_names.rs` |

## Why

`upload_dir` (T56) sends each file of the folder through `ops::reserve_remote`, written for a **single** upload into
a folder the user already has. That function lists the whole remote folder, then treats a name as taken when the
folder holds `<name>` **or** `<name>.part`. Inside the folder `upload_dir` has just created, this is wrong twice
(read in the code, global review of 2026-11-09, not measured):

1. **A file silently changes name.** A local folder that holds both `report` and `report.part`: when `report.part`
   is sent first, `report` is "taken" and lands on the server as `report (1)`. Which one goes first depends on the
   order the local file system lists the folder in.
2. **One listing per file.** A folder of N files costs N listings of a folder that grows to N entries: the work
   grows with N². Nothing in that folder can collide, since TunL created it a moment ago.

## Reuse (do not rewrite)

- `reserve_part` in `src-tauri/src/sftp/tree.rs` (T55): the download side already picks a free `.part` beside its
  target without listing. Do the same on the remote side.
- `ops::suffixed`, `ops::is_taken`, `ops::join`, `ops::map_sftp_error`, and `OpenFlags::CREATE | EXCLUDE | WRITE`
  as `reserve_remote` uses them.
- `transfer::copy`, `Cumulative`: unchanged.

## Contract

- In `upload_dir`, a file's final remote name is **always** its local name. Nothing is renamed to `name (1)`.
- Each file still goes through a temporary file created with `CREATE | EXCLUDE | WRITE` in its remote folder, then
  renamed to its final name; the temporary file is removed on any failure or cancel. Its name is `<name>.part`, or
  the next free `suffixed("<name>.part", n)` when that name exists (a real file called `<name>.part` sent before).
- `tree_upload.rs` no longer calls `reserve_remote` nor `ops::list`: no listing per file.
- Unchanged: the top folder takes a free name (`reserve_remote_dir`), links are skipped and counted, `Counted`
  then cumulative `Progress`, exactly one final event, and a single-file `upload` (`transfer.rs`) keeps
  `reserve_remote`.

## Pitfalls

- Do not change `ops::reserve_remote`: the single upload and its tests (`ssh_upload_race.rs`, T47) rely on it.
- `is_taken` only says "the server answered `Failure`". Keep the bound of 100 tries, then fail with a clear
  `ErrorKind::Sftp` message, as `reserve_remote` does.
- The rename at the end replaces nothing: the final name is free because the folder is new and each local name is
  unique in its folder.
- `tree_upload.rs` is at 268 lines; a helper of about 30 lines fits. Functions stay under 50 lines.

## Contract tests

### `src-tauri/tests/ssh_upload_tree_names.rs`

```rust
//! T67 against the podman target: in a folder upload, a file and its `.part` twin both keep their names, and no
//! temporary file is left. `npm run test:ssh`.
#![cfg(feature = "test-env")]

mod support;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use russh_sftp::client::SftpSession;
use support::{TestEnv, context, respond};
use tokio_util::sync::CancellationToken;
use tunl_lib::prompts::PromptBroker;
use tunl_lib::secrets::{SecretKind, SecretStore, SecretValue};
use tunl_lib::sessions::{SessionEvent, SessionSink};
use tunl_lib::sftp::ops;
use tunl_lib::sftp::session::open_sftp;
use tunl_lib::sftp::transfer::{TransferEvent, TransferSink};
use tunl_lib::sftp::tree::upload_dir;
use tunl_lib::ssh::auth::AuthPlan;
use tunl_lib::ssh::link::{SshLink, establish};
use tunl_lib::ssh::session::SshTarget;
use uuid::Uuid;

struct Quiet;

impl SessionSink for Quiet {
    fn event(&self, _event: SessionEvent) {}
    fn output(&self, _bytes: Vec<u8>) {}
}

#[derive(Default)]
struct Events(Mutex<Vec<TransferEvent>>);

impl TransferSink for Events {
    fn event(&self, event: TransferEvent) {
        self.0.lock().unwrap().push(event);
    }
}

impl Events {
    fn all(&self) -> Vec<TransferEvent> {
        self.0.lock().unwrap().clone()
    }
}

/// A link to the target, its SFTP session, and a fresh remote directory.
async fn sftp(env: &TestEnv, dir: &Path) -> (SshLink, SftpSession, String) {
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
    let base = format!("/tmp/tunl-up-names-{}", Uuid::new_v4());
    ops::mkdir(&sftp, &base).await.unwrap();
    (link, sftp, base)
}

/// `<root>/twins/{f0, f0.part, … f7, f7.part}`. The pairs are created in both orders, so that at least one
/// `.part` twin is read before its plain file whatever order the file system lists a folder in.
fn twin_tree(root: &Path) -> PathBuf {
    let top = root.join("twins");
    std::fs::create_dir_all(&top).unwrap();
    for n in 0..8 {
        let plain = top.join(format!("f{n}"));
        let part = top.join(format!("f{n}.part"));
        if n % 2 == 0 {
            std::fs::write(&plain, format!("plain {n}")).unwrap();
            std::fs::write(&part, format!("part {n}")).unwrap();
        } else {
            std::fs::write(&part, format!("part {n}")).unwrap();
            std::fs::write(&plain, format!("plain {n}")).unwrap();
        }
    }
    top
}

#[tokio::test]
async fn a_file_and_its_part_twin_both_keep_their_names() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, base) = sftp(&env, dir.path()).await;
    let local = tempfile::tempdir().unwrap();
    let twins = twin_tree(local.path());

    let events = Events::default();
    upload_dir(&sftp, &twins, &base, CancellationToken::new(), &events).await;

    assert_eq!(
        events.all().last(),
        Some(&TransferEvent::Done {
            path: format!("{base}/twins")
        })
    );
    let mut names: Vec<String> = ops::list(&sftp, &format!("{base}/twins"))
        .await
        .unwrap()
        .into_iter()
        .map(|entry| entry.name)
        .collect();
    names.sort();
    let mut expected: Vec<String> = (0..8)
        .flat_map(|n| [format!("f{n}"), format!("f{n}.part")])
        .collect();
    expected.sort();
    assert_eq!(names, expected, "every file keeps its name, nothing is left");
    for n in 0..8 {
        assert_eq!(
            sftp.read(format!("{base}/twins/f{n}")).await.unwrap(),
            format!("plain {n}").into_bytes()
        );
        assert_eq!(
            sftp.read(format!("{base}/twins/f{n}.part")).await.unwrap(),
            format!("part {n}").into_bytes()
        );
    }
    link.disconnect().await;
}
```

## Steps

1. The test: `node scripts/contract-tests.mjs T67`.
2. `tree_upload.rs`: reserve the temporary file without listing, keep the final name.
   `cd src-tauri && cargo check --all-targets --features test-env`.
3. `npm run test:ssh` (the new test, and `ssh_upload_tree.rs`, `ssh_upload_race.rs`, `ssh_transfer.rs` still green).
4. `npm run format`, `npm run review`, checkboxes, status, commit
   `fix: a folder upload keeps every file name and lists nothing per file (T67)`.

## Acceptance criteria

- [ ] `npm run review` passes, and `node scripts/contract-tests.mjs T67 --check` prints `OK` everywhere.
- [ ] `grep -n "reserve_remote(\|ops::list\|list(" src-tauri/src/sftp/tree_upload.rs` prints nothing
      (`reserve_remote_dir` is fine).
- [ ] `src-tauri/src/sftp/ops.rs` and `src-tauri/src/sftp/transfer.rs` are unchanged (`git diff --stat`).
- [ ] No new `project-rules: allow` exception.

## For Florian to look at

In the real app: drop a folder of a few thousand small files (a `node_modules`, a photo folder) on an SFTP tab; the
transfer should move at a steady pace to the end instead of slowing down as the folder fills.
