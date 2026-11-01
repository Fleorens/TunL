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
