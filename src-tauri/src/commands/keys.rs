//! The two SSH-key commands the frontend calls: list `~/.ssh` and generate a key (T62).
use std::path::PathBuf;

use crate::error::{AppError, AppResult, ErrorKind};
use crate::secrets::SecretValue;
use crate::ssh::keygen::{SshKeyFile, generate_ed25519, list_keys, valid_key_name};

/// `~/.ssh`, or `None` when the user has no home directory.
pub(crate) fn ssh_dir() -> Option<PathBuf> {
    std::env::home_dir().map(|home| home.join(".ssh"))
}

/// The key pairs of `~/.ssh`. No home directory: none.
#[tauri::command]
pub async fn ssh_keys_list() -> AppResult<Vec<SshKeyFile>> {
    Ok(ssh_dir().map(|dir| list_keys(&dir)).unwrap_or_default())
}

/// Create an ed25519 pair in `~/.ssh` (S3: the passphrase encrypts the private key).
///
/// The name is checked first, before looking for the home directory, so a bad name writes nothing.
#[tauri::command]
pub async fn ssh_key_generate(
    name: String,
    comment: String,
    passphrase: Option<SecretValue>,
) -> AppResult<SshKeyFile> {
    if !valid_key_name(&name) {
        return Err(AppError::validation("name", "is not a valid key file name"));
    }
    let dir = ssh_dir().ok_or_else(|| AppError::new(ErrorKind::Io, "no home directory"))?;
    generate_ed25519(
        &dir,
        &name,
        &comment,
        passphrase.as_ref().map(SecretValue::expose),
    )
}
