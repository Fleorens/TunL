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
