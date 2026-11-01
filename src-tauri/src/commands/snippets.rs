use tauri::State;
use uuid::Uuid;

use crate::error::{AppError, AppResult};
use crate::state::AppState;
use crate::store::snippets::{
    Snippet, SnippetInput, load_snippets, normalize_snippet, save_snippets,
};

/// The saved commands, in order, to offer on a tab (T61).
#[tauri::command]
pub async fn snippets_list(state: State<'_, AppState>) -> AppResult<Vec<Snippet>> {
    load_snippets(&state.paths.config_dir, crate::clock::now_ms())
}

/// Validate and append a fresh snippet at the end of the list. The file is read, changed, and rewritten under the
/// snippets lock, so two close creations do not overwrite one another (T61).
#[tauri::command]
pub async fn snippet_create(state: State<'_, AppState>, input: SnippetInput) -> AppResult<Snippet> {
    let config_dir = state.paths.config_dir.clone();
    let (connection_ids, group_ids) = snippet_ids(&state).await;
    let _lock = state.snippets_lock.lock().await;

    let snippets = load_snippets(&config_dir, crate::clock::now_ms())?;
    let input = normalize_snippet(&input, &connection_ids, &group_ids)?;
    let snippet = Snippet {
        id: Uuid::new_v4(),
        name: input.name,
        text: input.text,
        scope: input.scope,
    };
    let mut next = snippets;
    next.push(snippet);
    save_snippets(&config_dir, &next)?;
    let created = next
        .last()
        .ok_or_else(|| AppError::internal("newly created snippet missing from list"))?;
    Ok(created.clone())
}

/// Apply validated `input` to an existing snippet, keeping its id.
#[tauri::command]
pub async fn snippet_update(
    state: State<'_, AppState>,
    id: Uuid,
    input: SnippetInput,
) -> AppResult<Snippet> {
    let config_dir = state.paths.config_dir.clone();
    let (connection_ids, group_ids) = snippet_ids(&state).await;
    let _lock = state.snippets_lock.lock().await;

    let mut snippets = load_snippets(&config_dir, crate::clock::now_ms())?;
    let input = normalize_snippet(&input, &connection_ids, &group_ids)?;
    let index = snippets
        .iter()
        .position(|snippet| snippet.id == id)
        .ok_or_else(|| AppError::not_found("snippet"))?;
    let updated = Snippet {
        id,
        name: input.name,
        text: input.text,
        scope: input.scope,
    };
    snippets[index] = updated.clone();
    save_snippets(&config_dir, &snippets)?;
    Ok(updated)
}

/// Remove a snippet, refusing an unknown id.
#[tauri::command]
pub async fn snippet_delete(state: State<'_, AppState>, id: Uuid) -> AppResult<()> {
    let config_dir = state.paths.config_dir.clone();
    let _lock = state.snippets_lock.lock().await;

    let mut snippets = load_snippets(&config_dir, crate::clock::now_ms())?;
    let index = snippets
        .iter()
        .position(|snippet| snippet.id == id)
        .ok_or_else(|| AppError::not_found("snippet"))?;
    snippets.remove(index);
    save_snippets(&config_dir, &snippets)?;
    Ok(())
}

/// The connection and group ids the store knows, for validating a snippet scope.
async fn snippet_ids(state: &AppState) -> (Vec<Uuid>, Vec<Uuid>) {
    let store = state.store.read().await;
    (
        store.connections.iter().map(|c| c.id).collect(),
        store.groups.iter().map(|g| g.id).collect(),
    )
}
