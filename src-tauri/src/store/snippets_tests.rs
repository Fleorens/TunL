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
    assert!(
        load_snippets(dir.path(), 1).unwrap().is_empty(),
        "no file, no snippet"
    );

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
    let many: Vec<Snippet> = (0..=MAX_SNIPPETS)
        .map(|i| snippet(&i.to_string()))
        .collect();
    assert_eq!(
        save_snippets(dir.path(), &many).unwrap_err().kind,
        ErrorKind::Validation
    );
    assert!(!dir.path().join("snippets.json").exists());
}

#[test]
fn a_snippet_is_trimmed_and_keeps_its_lines() {
    let clean = normalize_snippet(
        &input("  Disk usage ", "df -h\r\ndu -sh *\rls\n\n  "),
        &[],
        &[],
    )
    .unwrap();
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
    refused(
        &input("big", &"x".repeat(MAX_SNIPPET_TEXT + 1)),
        &[],
        &[],
        "text",
    );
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
