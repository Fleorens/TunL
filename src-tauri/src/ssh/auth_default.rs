//! The default private keys tried by the quick connection (`AuthPlan::Auto`), before the password.
//!
//! Like OpenSSH, the user's default key files are tried when no key is configured: an encrypted or
//! unreadable key is skipped silently, a refusal moves to the next key, and a connection error ends
//! the attempt (docs/06, S7: no key material ever reaches a log or an error).
use std::path::Path;

use russh::client::Handle;
use russh::keys::load_secret_key;

use crate::error::ErrorKind;
use crate::ssh::SshContext;
use crate::ssh::auth::{AuthTarget, default_key_paths};
use crate::ssh::auth_secret::offer_key;
use crate::ssh::handler::ClientHandler;

/// Try each default key of `home` (OpenSSH order: ed25519, ecdsa, rsa). Returns true as soon as
/// the server accepts a key; false when every key was refused, none was usable, or the connection
/// is gone (the caller then falls back to the password).
pub(crate) async fn default_keys_sign(
    handle: &mut Handle<ClientHandler>,
    home: &Path,
    target: &AuthTarget,
    ctx: &SshContext,
) -> bool {
    for path in default_key_paths(home) {
        let key = match load_secret_key(&path, None) {
            Ok(key) => key,
            Err(_) => {
                // Encrypted or unreadable: skip it, the path alone is logged (no key material).
                log::debug!("skipping the default key {}", path.display());
                continue;
            }
        };
        match offer_key(handle, key, target, ctx).await {
            Ok(true) => return true,
            Ok(false) => {}
            // The server refused this key: try the next default one.
            Err(error) if error.kind == ErrorKind::Auth => {}
            // The connection is gone, or the error is not a refusal: stop trying the other keys.
            Err(_) => return false,
        }
    }
    false
}
