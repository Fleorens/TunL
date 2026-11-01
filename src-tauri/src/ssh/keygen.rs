//! Generate and list ed25519 SSH keys (T62, docs/06-securite.md S1-S5).
//!
//! A key is written as an OpenSSH pair: the private key at mode 0600, the public key at 0644. The
//! [`SshKeyFile`] the list and generation return carries public material only, never the private key.
use std::fs::{self, DirBuilder, OpenOptions};
use std::io::Write;
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::Path;

use rand::rng;
use russh::keys::ssh_key::LineEnding;
use russh::keys::{Algorithm, HashAlg, PrivateKey, PublicKey};

use crate::error::{AppError, AppResult};

/// The SSH keys folder, as shown to the user in paths and messages (docs/04 §10).
pub const SSH_DIR: &str = "~/.ssh";
/// A key file name is at most this many characters (OpenSSH's limit).
pub const MAX_NAME_LEN: usize = 64;

/// One SSH key as the Settings tab lists it: public material only, never the private key (S4).
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize, ts_rs::TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]
pub struct SshKeyFile {
    /// The file name without extension (e.g. `id_ed25519`).
    pub name: String,
    /// The private key path, shown with the `~/.ssh/` prefix.
    pub private_path: String,
    /// The algorithm, e.g. `ssh-ed25519`.
    pub algorithm: String,
    /// The trailing comment, empty when the key has none.
    pub comment: String,
    /// Whether the private key file is present beside the public one.
    pub has_private: bool,
    /// The public key in OpenSSH format (`ssh-ed25519 … comment`).
    pub public_key: String,
    /// The SHA256 fingerprint, as a prompt shows it.
    pub fingerprint: String,
}

/// A key file name: not empty, at most 64 characters, no path separator or whitespace, not hidden,
/// and not already the `.pub` suffix of its own public key.
pub fn valid_key_name(name: &str) -> bool {
    if name.is_empty() || name.chars().count() > MAX_NAME_LEN {
        return false;
    }
    if name.starts_with('.') || name.ends_with(".pub") {
        return false;
    }
    name.chars().all(|c| c != '/' && !c.is_whitespace())
}

/// True when `text` holds a control character: a newline would break the public key line.
fn has_control_char(text: &str) -> bool {
    text.chars().any(|c| c.is_control())
}

/// Write `contents` to `path` at exactly `mode`, whatever the umask is (docs/06, S9).
fn write_file(path: &Path, contents: &[u8], mode: u32) -> AppResult<()> {
    let mut file = OpenOptions::new()
        .write(true)
        .create(true)
        .mode(mode)
        .open(path)?;
    file.write_all(contents)?;
    fs::set_permissions(path, fs::Permissions::from_mode(mode))?;
    Ok(())
}

/// Generate an ed25519 pair in `home`, writing `<name>` (0600) then `<name>.pub` (0644).
///
/// Refuses before writing when the name or comment is invalid or when `<name>` or `<name>.pub`
/// already exists, and never overwrites an existing file. An empty passphrase is no passphrase;
/// any other encrypts the private key (S3).
pub fn generate_ed25519(
    home: &Path,
    name: &str,
    comment: &str,
    passphrase: Option<&str>,
) -> AppResult<SshKeyFile> {
    // Validate the name and comment before looking up the home directory (refuse early, write nothing).
    if !valid_key_name(name) {
        return Err(AppError::validation("name", "is not a valid key file name"));
    }
    if has_control_char(comment) {
        return Err(AppError::validation(
            "comment",
            "must not contain a control character",
        ));
    }

    let private_path = home.join(name);
    let public_path = home.join(format!("{name}.pub"));
    if private_path.exists() || public_path.exists() {
        return Err(AppError::validation(
            "name",
            "A file with this name already exists in ~/.ssh.",
        ));
    }

    // Create ~/.ssh privately only when it is missing, so an existing folder keeps its mode.
    if !home.exists() {
        DirBuilder::new().recursive(true).mode(0o700).create(home)?;
        fs::set_permissions(home, fs::Permissions::from_mode(0o700))?;
    }

    let mut rng = rng();
    let mut private = PrivateKey::random(&mut rng, Algorithm::Ed25519)
        .map_err(|error| AppError::internal(error.to_string()))?;
    private.set_comment(comment);

    // An empty passphrase is no passphrase; any other encrypts the private key with a bcrypt KDF.
    if let Some(passphrase) = passphrase.filter(|value| !value.is_empty()) {
        private = private
            .encrypt(&mut rng, passphrase)
            .map_err(|error| AppError::internal(error.to_string()))?;
    }
    let public = private.public_key().clone();

    // Write the private key first, privately, then the public key.
    let private_openssh = private
        .to_openssh(LineEnding::LF)
        .map_err(|error| AppError::internal(error.to_string()))?;
    write_file(&private_path, private_openssh.as_bytes(), 0o600)?;

    let public_line = public
        .to_openssh()
        .map_err(|error| AppError::internal(error.to_string()))?;
    write_file(&public_path, format!("{public_line}\n").as_bytes(), 0o644).inspect_err(|_| {
        // The public key could not be written: remove the private key just created so nothing private is left behind.
        let _ = fs::remove_file(&private_path);
    })?;

    Ok(SshKeyFile {
        name: name.to_string(),
        private_path: format!("{SSH_DIR}/{name}"),
        algorithm: private.algorithm().as_str().to_string(),
        comment: private.comment().as_str_lossy().to_string(),
        has_private: true,
        public_key: public_line,
        fingerprint: private.fingerprint(HashAlg::Sha256).to_string(),
    })
}

/// List the keys of `home` as the Settings tab lists them, sorted by name.
///
/// A key is one `<name>.pub` that parses as a public key; `has_private` is set when `<name>` is
/// present. A missing folder, an unreadable line and a non-key file are skipped, never an error.
pub fn list_keys(home: &Path) -> Vec<SshKeyFile> {
    let entries = match fs::read_dir(home) {
        Ok(entries) => entries,
        Err(_) => return Vec::new(),
    };

    let mut keys = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        // Only `<name>.pub` files name a key; `config` or `junk.pub` (no valid key) are skipped.
        let Some(name) = path
            .file_name()
            .and_then(|name| name.to_str())
            .and_then(|name| name.strip_suffix(".pub"))
        else {
            continue;
        };
        let Ok(content) = fs::read_to_string(&path) else {
            continue;
        };
        let Ok(public) = PublicKey::from_openssh(&content) else {
            continue;
        };

        keys.push(SshKeyFile {
            name: name.to_string(),
            private_path: format!("{SSH_DIR}/{name}"),
            algorithm: public.algorithm().as_str().to_string(),
            comment: public.comment().as_str_lossy().to_string(),
            has_private: home.join(name).exists(),
            public_key: public.to_openssh().unwrap_or_default(),
            fingerprint: public.fingerprint(HashAlg::Sha256).to_string(),
        });
    }

    keys.sort_by(|a, b| a.name.cmp(&b.name));
    keys
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_and_refuses_the_contract_names() {
        let long = "k".repeat(65);
        for name in [
            "",
            ".hidden",
            "../evil",
            "a/b",
            "key.pub",
            "with space",
            long.as_str(),
        ] {
            assert!(!valid_key_name(name));
        }
        for name in ["id_ed25519", "work-2026.key", "a"] {
            assert!(valid_key_name(name));
        }
    }

    #[test]
    fn creates_the_folder_privately_when_missing() {
        let home = tempfile::tempdir().unwrap();
        let ssh = home.path().join(".ssh");
        assert!(!ssh.exists());

        let key = generate_ed25519(&ssh, "id_ed25519", "me@laptop", None).unwrap();

        assert_eq!(key.private_path, format!("{SSH_DIR}/id_ed25519"));
        assert_eq!(key.algorithm, "ssh-ed25519");
        assert_eq!(key.comment, "me@laptop");
        assert!(key.has_private);
        assert!(key.public_key.starts_with("ssh-ed25519 "));
        assert!(key.fingerprint.starts_with("SHA256:"));
    }
}
