# T69 — Quitting ends what was running: sessions, FreeRDP, edited files

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T68 |
| **Read first** | `docs/01-architecture.md` §6 (sessions, cancel); `docs/06-securite.md` rules S8 and S9 |
| **Deliverable** | `src-tauri/src/sessions.rs`, `state.rs`, `lib.rs`, the spawns of `commands/ssh.rs`, `commands/sftp.rs`, `commands/rdp.rs`, `commands/transfer.rs`; `src-tauri/src/shutdown_tests.rs` |

## Why

Nothing runs when TunL quits: `lib.rs` calls `.run(...)` and the process ends. A reload of the page ends the
sessions (`end_all_sessions`, T30b), a quit does not (read in the code, global review of 2026-11-09; the effects
below are assumed, not observed):

- a FreeRDP window started by TunL stays open after TunL is gone (`kill_on_drop` needs the task to be dropped, and
  the process exits first); behind a bastion its tunnel is gone, so that window freezes;
- the local copies of remote files being edited (T57) stay in `$XDG_RUNTIME_DIR/tunl/edit` until the next start;
- SSH connections are cut without a disconnect message, and a download in progress leaves its `.part` behind.

## Reuse (do not rewrite)

- `AppState::end_all_sessions` (T30b): cancels the sessions, the transfers and the prompts.
- `sftp::edit::clear_edits`: removes the edit folder; a missing folder is not an error.
- `tokio_util::task::TaskTracker` (tokio-util 0.7, already a dependency): `track_future`, `close`, `wait`.
- The cancel branches that already clean up: `rdp::launch::watch` kills the client, `run_ssh_session` and
  `run_sftp_session` disconnect their link, a cancelled transfer removes its `.part`.

## Contract

### `sessions.rs`

```rust
use tokio_util::task::task_tracker::TrackedFuture;

impl SessionRegistry {
    /// Wrap the task of a session (or of a transfer) so `shutdown` can wait for it. The wrapper is `'static`
    /// when `future` is: it never borrows the registry.
    pub fn track<F: Future>(&self, future: F) -> TrackedFuture<F>;

    /// Cancel every session (`close_all`), then wait until every tracked task has ended, at most `delay`.
    /// `true` when they all ended in time. Calling it again is harmless.
    pub async fn shutdown(&self, delay: Duration) -> bool;
}
```

### `state.rs`

```rust
impl AppState {
    /// What quitting does: `end_all_sessions`, wait for the tracked tasks (`sessions.shutdown(delay)`), then
    /// remove the edit folder when there is one (`clear_edits`; a failure is logged with `log::warn!`).
    pub async fn shutdown(&self, delay: Duration);
}
```

### Wiring

- Every task spawned for a session or a transfer is tracked: the `tauri::async_runtime::spawn` of `ssh_open`,
  `sftp_open`, `spawn_rdp`, `sftp_download` and `sftp_upload` receive `registry.track(async move { … })`.
- `lib.rs`: build the app, then run it with a callback; on `tauri::RunEvent::Exit`, when the state exists, block on
  `state.shutdown(SHUTDOWN_DELAY)` with `tauri::async_runtime::block_on`. `SHUTDOWN_DELAY` is 2 seconds, a `const`
  in `lib.rs`. Log one `log::info!` line saying whether everything ended in time.

```rust
// The shape expected in lib.rs (the builder chain above `.build` is unchanged).
let app = tauri::Builder::default()
    // …plugins, setup, on_page_load, invoke_handler…
    .build(tauri::generate_context!())
    // project-rules: allow no-panic-in-app-code — run() has no caller to hand an error to
    .expect("error while running TunL");
app.run(|handle, event| {
    if let tauri::RunEvent::Exit = event {
        // …state.shutdown(SHUTDOWN_DELAY)…
    }
});
```

## Pitfalls

- `sessions.track(async move { … sessions.remove(id) … })` does not compile when the block moves the same `Arc` the
  call borrows: take a second clone of the registry for the tracking.
- `TaskTracker::wait` only completes once the tracker is **closed** and empty: `shutdown` closes it first. A closed
  tracker still accepts `track_future`, so nothing else changes for a page reload (`end_all_sessions` alone, T30b).
- If `tokio_util::task` does not resolve, add `features = ["rt"]` to the existing `tokio-util` line of
  `src-tauri/Cargo.toml`. This is allowed here (a feature of a crate already present). `Cargo.lock` must gain **no**
  new package: if `git diff src-tauri/Cargo.lock` shows one, STOP and report it.
- `shutdown` must not hold a `std::sync::Mutex` guard across an `.await` (clippy refuses it): `close_all` already
  releases the lock before cancelling.
- The existing exception comment above `.expect("error while running TunL")` moves with the `expect`; add no other
  `project-rules: allow`.
- If `block_on` panics or hangs in the `Exit` callback, STOP and report the exact message: do not replace it with a
  sleep or a detached thread.
- `lib.rs` is at 205 lines, `sessions.rs` at 196: both stay under 400.

## Contract tests

### `src-tauri/src/shutdown_tests.rs`

```rust
//! T69: quitting cancels what was running, waits for it to end, then clears the private edit folder.
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::paths::AppPaths;
use crate::secrets::SecretStore;
use crate::sessions::{SessionHandle, SessionRegistry};
use crate::state::AppState;

fn handle() -> SessionHandle {
    let (input, _receiver) = mpsc::unbounded_channel();
    SessionHandle {
        cancel: CancellationToken::new(),
        input,
    }
}

#[tokio::test]
async fn shutdown_cancels_the_sessions_and_waits_for_their_tasks() {
    let registry = Arc::new(SessionRegistry::new());
    let session = handle();
    let cancel = session.cancel.clone();
    registry.insert(Uuid::new_v4(), session).unwrap();
    let cleaned = Arc::new(AtomicBool::new(false));
    let flag = cleaned.clone();
    tokio::spawn(registry.track(async move {
        cancel.cancelled().await;
        // What a session does once cancelled: kill its client, disconnect its link.
        tokio::time::sleep(Duration::from_millis(50)).await;
        flag.store(true, Ordering::SeqCst);
    }));

    assert!(registry.shutdown(Duration::from_secs(5)).await);
    assert!(cleaned.load(Ordering::SeqCst));
    assert!(registry.is_empty());
}

#[tokio::test]
async fn shutdown_gives_up_after_the_delay() {
    let registry = SessionRegistry::new();
    tokio::spawn(registry.track(std::future::pending::<()>()));

    assert!(!registry.shutdown(Duration::from_millis(50)).await);
}

#[tokio::test]
async fn shutdown_with_nothing_running_returns_at_once_and_twice() {
    let registry = SessionRegistry::new();

    assert!(registry.shutdown(Duration::from_secs(5)).await);
    assert!(registry.shutdown(Duration::from_secs(5)).await);
}

#[tokio::test]
async fn the_app_shutdown_ends_the_sessions_and_clears_the_edit_folder() {
    let dir = tempfile::tempdir().unwrap();
    let edit_dir = dir.path().join("run").join("tunl").join("edit");
    let paths = AppPaths {
        config_dir: dir.path().join("config"),
        data_dir: dir.path().join("data"),
        log_dir: dir.path().join("logs"),
        edit_dir: Some(edit_dir.clone()),
    };
    paths.ensure_created().unwrap();
    std::fs::create_dir_all(edit_dir.join("one-edit")).unwrap();
    std::fs::write(edit_dir.join("one-edit").join("notes.txt"), b"kept until quit").unwrap();
    let state = AppState::from_disk(&paths, 1_000, SecretStore::memory()).unwrap();
    let session = handle();
    let token = session.cancel.clone();
    state.sessions.insert(Uuid::new_v4(), session).unwrap();

    state.shutdown(Duration::from_secs(1)).await;

    assert!(token.is_cancelled());
    assert!(state.sessions.is_empty());
    assert!(!edit_dir.exists());
}

#[tokio::test]
async fn the_app_shutdown_without_an_edit_folder_is_fine() {
    let dir = tempfile::tempdir().unwrap();
    let paths = AppPaths {
        config_dir: dir.path().join("config"),
        data_dir: dir.path().join("data"),
        log_dir: dir.path().join("logs"),
        edit_dir: None,
    };
    paths.ensure_created().unwrap();
    let state = AppState::from_disk(&paths, 1_000, SecretStore::memory()).unwrap();

    state.shutdown(Duration::from_secs(1)).await;

    assert!(state.sessions.is_empty());
}
```

## Steps

1. The tests: `node scripts/contract-tests.mjs T69`, then declare the module in `lib.rs`
   (`#[cfg(test)] mod shutdown_tests;`, with the other test modules).
2. `SessionRegistry::track` and `shutdown`, `AppState::shutdown`: `cd src-tauri && cargo test shutdown`.
3. Track the five spawns, then the `Exit` callback in `lib.rs`: `npm run verify:rust`.
4. `npm run format`, `npm run review`, checkboxes, status, commit
   `fix: quitting ends the sessions, the RDP client and the edited copies (T69)`.

## Acceptance criteria

- [ ] `npm run review` passes, and `node scripts/contract-tests.mjs T69 --check` prints `OK` everywhere.
- [ ] `grep -c "\.track(" src-tauri/src/commands/ssh.rs src-tauri/src/commands/sftp.rs src-tauri/src/commands/rdp.rs src-tauri/src/commands/transfer.rs`
      prints at least 1 for each of the first three files and 2 for `transfer.rs`.
- [ ] `grep -n "RunEvent::Exit" src-tauri/src/lib.rs` prints one line.
- [ ] `git diff src-tauri/Cargo.lock` shows no new package.
- [ ] No new `project-rules: allow` exception (the one on `expect` only moved).

## For Florian to look at

In the real app (`npm run tauri dev`), with FreeRDP installed:
- open an RDP session, then close the TunL window: the FreeRDP window closes too;
- edit a remote file from an SFTP tab, quit TunL, then `ls $XDG_RUNTIME_DIR/tunl/edit`: the folder is gone;
- quit with an SSH tab open: on the server, `journalctl -u sshd` (or `ss -tn`) shows the session closed at once.
