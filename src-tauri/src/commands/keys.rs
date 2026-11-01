//! The two SSH-key commands the frontend calls: list `~/.ssh` and generate a key (T62).
//!
//! The home directory is read from the app state, never from the arguments `ipc.ts` sends, so the UI
//! never sees where the keys live on disk.
use tauri::State;

use crate::error::AppResult;
use crate::ssh::keygen::{generate_ed25519, list_keys, SshKeyFile};
use crate::state::AppState;

/// The SSH keys folder inside the app config directory (docs/01-architecture.md §9).
fn ssh_dir(state: &AppState) -> std::path::PathBuf {
    state.paths.config_dir.join(".ssh")
}

/// List the keys of `~/.ssh`, as the Settings tab lists them. No argument.
#[tauri::command]
pub async fn ssh_keys_list(state: State<'_, AppState>) -> AppResult<Vec<SshKeyFile>> {
    Ok(list_keys(&ssh_dir(&state)))
}

/// Generate an ed25519 key in `~/.ssh` (S3: the passphrase encrypts the private key).
///
/// The name is validated before the home directory is touched, so a bad name writes nothing.
#[tauri::command]
pub async fn ssh_key_generate(
    state: State<'_, AppState>,
    name: String,
    comment: String,
    passphrase: Option<String>,
) -> AppResult<SshKeyFile> {
    let home = ssh_dir(&state);
    generate_ed25519(&home, &name, &comment, passphrase.as_deref())
}
