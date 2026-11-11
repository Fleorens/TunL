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
    std::fs::write(
        edit_dir.join("one-edit").join("notes.txt"),
        b"kept until quit",
    )
    .unwrap();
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
