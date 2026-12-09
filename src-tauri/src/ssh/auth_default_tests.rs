//! Unit tests of `default_key_paths`, the default key files tried by the quick connection.
use std::fs;

use super::auth::default_key_paths;

#[test]
fn no_default_key_when_no_key_file_exists() {
    let dir = tempfile::tempdir().unwrap();
    assert!(default_key_paths(dir.path()).is_empty());
}

#[test]
fn default_keys_keep_the_openssh_order() {
    let dir = tempfile::tempdir().unwrap();
    let ssh = dir.path().join(".ssh");
    fs::create_dir(&ssh).unwrap();
    fs::write(ssh.join("id_rsa"), "not a real key").unwrap();
    fs::write(ssh.join("id_ed25519"), "not a real key").unwrap();
    assert_eq!(
        default_key_paths(dir.path()),
        vec![ssh.join("id_ed25519"), ssh.join("id_rsa")]
    );
}

#[test]
fn a_directory_named_like_a_key_is_ignored() {
    let dir = tempfile::tempdir().unwrap();
    let ssh = dir.path().join(".ssh");
    fs::create_dir_all(ssh.join("id_ecdsa")).unwrap();
    fs::write(ssh.join("id_rsa"), "not a real key").unwrap();
    assert_eq!(default_key_paths(dir.path()), vec![ssh.join("id_rsa")]);
}
