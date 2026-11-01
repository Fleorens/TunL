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
