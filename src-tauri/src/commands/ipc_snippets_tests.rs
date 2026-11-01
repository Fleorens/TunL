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
    assert_eq!(
        ok(&webview, "snippets_list", json!({}))[0]["text"],
        "df -h /"
    );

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
