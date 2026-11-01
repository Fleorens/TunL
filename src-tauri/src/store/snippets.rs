use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use serde::{Deserialize, Serialize};
use ts_rs::TS;
use uuid::Uuid;

use super::file;
use crate::error::{AppError, AppResult, ErrorKind};

/// A saved command: a name, a text sent to the terminal, and where it is offered. Not a secret (S1): the UI says
/// so, and nothing here is ever encrypted.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct Snippet {
    pub id: Uuid,
    pub name: String,
    /// One or more lines, `\n` only; sent with a bracketed paste, never with a final Enter.
    pub text: String,
    /// Where it is offered. Empty: everywhere (quick connections included).
    pub scope: Vec<SnippetScope>,
}

/// One place a snippet is offered: a saved connection, or every connection of a group.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(tag = "type", rename_all = "camelCase")]
#[ts(export)]
pub enum SnippetScope {
    Connection { id: Uuid },
    Group { id: Uuid },
}

/// What the UI sends to create or change a snippet.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SnippetInput {
    pub name: String,
    pub text: String,
    pub scope: Vec<SnippetScope>,
}

/// File name of the saved commands store, inside the config directory (docs/10-fonctions-a-venir.md).
pub const SNIPPETS_FILE: &str = "snippets.json";
/// The most snippets kept, so a long list cannot grow the file without bound.
pub const MAX_SNIPPETS: usize = 200;
/// The longest snippet name, in characters, after trimming.
pub const MAX_SNIPPET_NAME: usize = 100;
/// The longest snippet text, in bytes, after normalizing.
pub const MAX_SNIPPET_TEXT: usize = 16 * 1024;

/// The only `snippets.json` version TunL writes.
const SNIPPETS_VERSION: u32 = 1;

/// The on-disk shape of `snippets.json`: versioned and camelCase (docs/05-modele-donnees.md §4).
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct SnippetFile {
    version: u32,
    snippets: Vec<Snippet>,
}

/// The saved snippets, in order. No file: none. An unreadable file (bad JSON, bad shape): moved aside with
/// `file::quarantine`, then none, with a `log::warn!` (never lost, never silently overwritten). A newer version:
/// `ErrorKind::Store`, and the file is left where it is.
pub fn load_snippets(config_dir: &Path, now_ms: i64) -> AppResult<Vec<Snippet>> {
    let path = config_dir.join(SNIPPETS_FILE);
    if !path.exists() {
        return Ok(Vec::new());
    }

    // Read the version before any typed deserialization, so a `version: 99` file with a changed shape is refused
    // as "newer" (docs/05-modele-donnees.md §4) instead of landing in quarantine.
    let contents = file::read(&path)?;
    let raw = match serde_json::from_str(&contents) {
        Ok(raw) => raw,
        Err(_) => return quarantine_then_default(&path, now_ms),
    };
    match version_of(&raw) {
        Some(version) if version > SNIPPETS_VERSION as u64 => {
            return Err(AppError::new(
                ErrorKind::Store,
                format!("{SNIPPETS_FILE} was created by a newer TunL (version {version})"),
            ));
        }
        _ => {}
    }

    match serde_json::from_value::<SnippetFile>(raw) {
        Ok(file) => {
            tighten_permissions(&path)?;
            Ok(file.snippets)
        }
        Err(_) => quarantine_then_default(&path, now_ms),
    }
}

/// Replace `snippets.json` (`{ "version": 1, "snippets": [...] }`, mode 0600). More than `MAX_SNIPPETS`:
/// `AppError::validation("snippets", …)`, nothing written.
pub fn save_snippets(config_dir: &Path, snippets: &[Snippet]) -> AppResult<()> {
    if snippets.len() > MAX_SNIPPETS {
        return Err(AppError::validation(
            "snippets",
            &format!("too many snippets (more than {MAX_SNIPPETS})"),
        ));
    }
    let path = config_dir.join(SNIPPETS_FILE);
    file::write_json_atomic(
        &path,
        &SnippetFile {
            version: SNIPPETS_VERSION,
            snippets: snippets.to_vec(),
        },
    )
}

/// Check and clean an input (a new value, the input untouched):
/// - `name`: trimmed; empty, longer than `MAX_SNIPPET_NAME`, or with a control character → `validation("name", …)`;
/// - `text`: `\r\n` and lone `\r` become `\n`, trailing white space and line breaks removed; empty, longer than
///   `MAX_SNIPPET_TEXT`, or with a control character other than `\n` and `\t` → `validation("text", …)`;
/// - `scope`: every id must be one of `connection_ids` (for `Connection`) or `group_ids` (for `Group`), else
///   `validation("scope", …)`; a repeated entry is dropped, the order kept.
pub fn normalize_snippet(
    input: &SnippetInput,
    connection_ids: &[Uuid],
    group_ids: &[Uuid],
) -> AppResult<SnippetInput> {
    let name = input.name.trim();
    if name.is_empty() {
        return Err(AppError::validation("name", "must not be empty"));
    }
    if name.chars().count() > MAX_SNIPPET_NAME {
        return Err(AppError::validation(
            "name",
            &format!("too long (more than {MAX_SNIPPET_NAME} characters)"),
        ));
    }
    if name.chars().any(char::is_control) {
        return Err(AppError::validation(
            "name",
            "must not contain a control character",
        ));
    }

    let text = normalize_text(&input.text);
    if text.is_empty() {
        return Err(AppError::validation("text", "must not be empty"));
    }
    if text.len() > MAX_SNIPPET_TEXT {
        return Err(AppError::validation(
            "text",
            &format!("too long (more than {MAX_SNIPPET_TEXT} bytes)"),
        ));
    }
    if text
        .chars()
        .any(|c| c.is_control() && c != '\n' && c != '\t')
    {
        return Err(AppError::validation(
            "text",
            "must not contain a control character",
        ));
    }

    let mut scope: Vec<SnippetScope> = Vec::new();
    for entry in &input.scope {
        match entry {
            SnippetScope::Connection { id } => {
                if !connection_ids.contains(id) {
                    return Err(AppError::validation(
                        "scope",
                        "references a connection that does not exist",
                    ));
                }
            }
            SnippetScope::Group { id } => {
                if !group_ids.contains(id) {
                    return Err(AppError::validation(
                        "scope",
                        "references a group that does not exist",
                    ));
                }
            }
        }
        if !scope.contains(entry) {
            scope.push(entry.clone());
        }
    }

    Ok(SnippetInput {
        name: name.to_string(),
        text,
        scope,
    })
}

/// Convert `\r\n` and lone `\r` to `\n`, then drop all trailing white space and line breaks.
fn normalize_text(text: &str) -> String {
    text.replace("\r\n", "\n")
        .replace('\r', "\n")
        .trim_end()
        .to_string()
}

/// Peeks the `version` field as a non-negative integer, before any typed deserialization.
fn version_of(raw: &serde_json::Value) -> Option<u64> {
    raw.get("version").and_then(serde_json::Value::as_u64)
}

/// Moves an unreadable file aside and starts empty (docs/06-securite.md, S9).
fn quarantine_then_default(path: &Path, now_ms: i64) -> AppResult<Vec<Snippet>> {
    let quarantined = file::quarantine(path, now_ms)?;
    log::warn!("{path:?} was unreadable and moved aside to {quarantined:?}; starting empty");
    Ok(Vec::new())
}

/// Forces mode 0600 on an existing store file when it is looser (docs/06-securite.md, S9).
fn tighten_permissions(path: &Path) -> AppResult<()> {
    if std::fs::metadata(path)?.permissions().mode() & 0o777 != 0o600 {
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
    }
    Ok(())
}
