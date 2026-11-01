//! Install a public key on a server's `~/.ssh/authorized_keys` (T62b), like `ssh-copy-id`.
//!
//! The pure helpers (`read_public_key`, `key_to_append`) are tested without a server. `install_public_key`
//! runs on an SFTP session: it creates `.ssh` and `authorized_keys` privately when they are missing, keeps
//! their mode when they exist, and appends the key's line at the end (never rewrites an existing line).
use std::path::Path;

use russh::keys::PublicKey;
use russh_sftp::client::SftpSession;
use russh_sftp::protocol::OpenFlags;
use serde::{Deserialize, Serialize};
use tokio::io::AsyncWriteExt;
use ts_rs::TS;

use crate::error::{AppError, AppResult, ErrorKind};
use crate::sftp::ops;
use crate::ssh::keygen::valid_key_name;

/// The outcome of an install: the key was appended, or a line already held it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub enum KeyInstall {
    Added,
    AlreadyPresent,
}

/// The public key line, split into its algorithm and its base64 data (options and comment are ignored):
/// two consecutive words of `key.to_openssh()`.
struct KeyParts {
    algorithm: String,
    data: String,
}

impl KeyParts {
    fn from(key: &PublicKey) -> AppResult<Self> {
        let line = key_line(key)?;
        let mut words = line.split_whitespace();
        Ok(Self {
            algorithm: words.next().unwrap_or_default().to_string(),
            data: words.next().unwrap_or_default().to_string(),
        })
    }

    /// True when a line holds this key: its algorithm and its base64 match, whatever its options or
    /// comment (docs/06 review). Options come before the algorithm, the comment after: only the two
    /// words around the algorithm count. Blank lines and lines starting with `#` never count.
    fn holds(&self, line: &str) -> bool {
        let trimmed = line.trim_start();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            return false;
        }
        // Any pair, not the first algorithm word: a quoted option may itself contain the algorithm's name.
        let words: Vec<&str> = trimmed.split_whitespace().collect();
        words
            .windows(2)
            .any(|pair| pair[0] == self.algorithm.as_str() && pair[1] == self.data.as_str())
    }
}

/// `key.to_openssh()`, one OpenSSH line, or an error when it is not one line: the parser keeps everything after
/// the base64 data as the comment, line breaks included, and a second line must never reach the server.
fn key_line(key: &PublicKey) -> AppResult<String> {
    let line = key
        .to_openssh()
        .map_err(|error| AppError::internal(format!("the public key is not one line: {error}")))?;
    if line.contains(['\n', '\r']) {
        return Err(AppError::validation("publicKeyPath", "is not one line"));
    }
    Ok(line)
}

/// Read the public key the UI chose. `public_key_path` must be exactly `~/.ssh/<name>.pub` with
/// `valid_key_name(<name>)`, else `validation("publicKeyPath", …)`; read from `ssh_dir`. A missing file:
/// `not_found`; a file that is not one OpenSSH public key on one line: `validation("publicKeyPath", …)`. The message never
/// quotes the file (S7).
pub fn read_public_key(ssh_dir: &Path, public_key_path: &str) -> AppResult<PublicKey> {
    // The path is `~/.ssh/<name>.pub` with a single, valid component (no "/", no "..", no traversal).
    let Some(rest) = public_key_path.strip_prefix("~/.ssh/") else {
        return Err(AppError::validation(
            "publicKeyPath",
            "must be ~/.ssh/<name>.pub",
        ));
    };
    let Some(name) = rest.strip_suffix(".pub") else {
        return Err(AppError::validation(
            "publicKeyPath",
            "must be ~/.ssh/<name>.pub",
        ));
    };
    if name.contains('/') || !valid_key_name(name) {
        return Err(AppError::validation(
            "publicKeyPath",
            "must be ~/.ssh/<name>.pub",
        ));
    }

    let path = ssh_dir.join(format!("{name}.pub"));
    let content = match std::fs::read_to_string(&path) {
        Ok(content) => content,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Err(AppError::not_found("the public key was not found"));
        }
        Err(error) if error.kind() == std::io::ErrorKind::InvalidData => {
            return Err(AppError::validation("publicKeyPath", "is not a public key"));
        }
        Err(error) => return Err(error.into()),
    };

    // One OpenSSH line, its final line break aside: anything more would be appended to the server's file.
    if content.trim_end().contains(['\n', '\r']) {
        return Err(AppError::validation("publicKeyPath", "is not one line"));
    }
    PublicKey::from_openssh(&content)
        .map_err(|_| AppError::validation("publicKeyPath", "is not a public key"))
}

/// What to append to an `authorized_keys` holding `existing`, or `None` when a line already holds `key`: two
/// consecutive words of the line are its algorithm and its base64 data (options before, comment after: ignored).
/// Blank lines and lines starting with `#` (after spaces) never count. The text is `key.to_openssh()` and `\n`,
/// preceded by `\n` when `existing` is not empty and does not end with one.
pub fn key_to_append(existing: &str, key: &PublicKey) -> AppResult<Option<String>> {
    let parts = KeyParts::from(key)?;

    if existing.lines().any(|line| parts.holds(line)) {
        return Ok(None);
    }

    let mut text = String::new();
    if !existing.is_empty() && !existing.ends_with('\n') {
        text.push('\n');
    }
    text.push_str(&key_line(key)?);
    text.push('\n');
    Ok(Some(text))
}

/// Install `key` in `<home>/.ssh/authorized_keys`, like `ssh-copy-id`: `.ssh` created then set to 0700 when it is
/// missing, the file created then set to 0600 when it is missing. An existing folder or file keeps its mode.
/// The text of `key_to_append` is written **at the end** (append): an existing line is never rewritten.
pub async fn install_public_key(
    sftp: &SftpSession,
    home: &str,
    key: &PublicKey,
) -> AppResult<KeyInstall> {
    let folder = ops::join(home, ".ssh");
    let file = ops::join(&folder, "authorized_keys");

    // `.ssh`: create it privately at 0700 when missing, keep it when present. A file where the folder should
    // be is a validation error, nothing is written (a link is followed by `metadata`, like ssh-copy-id).
    match sftp
        .metadata(&folder)
        .await
        .map_err(|error| ops::map_sftp_error("stat", &folder, &error))
    {
        Ok(meta) if meta.file_type().is_dir() => {}
        Ok(_) => return Err(AppError::validation(".ssh", "is not a folder")),
        Err(AppError {
            kind: ErrorKind::NotFound,
            ..
        }) => {
            ops::mkdir(sftp, &folder).await?;
            ops::chmod(sftp, &folder, 0o700).await?;
        }
        Err(error) => return Err(error),
    }

    // The existing content, empty when the file is absent. A folder where the file should be is a
    // validation error (nothing is written); a missing file is created below; a link is followed.
    let (existing, existed) = match sftp
        .metadata(&file)
        .await
        .map_err(|error| ops::map_sftp_error("stat", &file, &error))
    {
        Ok(meta) if meta.file_type().is_file() => {
            let bytes = sftp
                .read(file.clone())
                .await
                .map_err(|error| ops::map_sftp_error("read", &file, &error))?;
            (String::from_utf8_lossy(&bytes).into_owned(), true)
        }
        Ok(_) => return Err(AppError::validation("authorizedKeys", "is not a file")),
        Err(AppError {
            kind: ErrorKind::NotFound,
            ..
        }) => (String::new(), false),
        Err(error) => return Err(error),
    };

    // Append the key's line, or nothing when a line already holds it.
    let Some(append) = key_to_append(&existing, key)? else {
        return Ok(KeyInstall::AlreadyPresent);
    };

    if existed {
        // Append at the end: an existing line is never rewritten, and a cut-off write loses only the new
        // key (docs/06 review). An existing file keeps its mode.
        let mut handle = sftp
            .open_with_flags(&file, OpenFlags::WRITE | OpenFlags::APPEND)
            .await
            .map_err(|error| ops::map_sftp_error("append", &file, &error))?;
        handle.write_all(append.as_bytes()).await?;
        handle.shutdown().await?;
    } else {
        // Create the file at 0600 whatever the umask is (docs/06, S9), then write the key.
        let mut handle = sftp
            .open_with_flags(&file, OpenFlags::CREATE | OpenFlags::WRITE)
            .await
            .map_err(|error| ops::map_sftp_error("create", &file, &error))?;
        handle.write_all(append.as_bytes()).await?;
        handle.shutdown().await?;
        ops::chmod(sftp, &file, 0o600).await?;
    }

    Ok(KeyInstall::Added)
}
