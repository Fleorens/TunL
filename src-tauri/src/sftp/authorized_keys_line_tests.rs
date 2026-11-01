//! T62b (correction): a local `.pub` holding a second line never slips it into the server's `authorized_keys`.
use russh::keys::PublicKey;

use super::authorized_keys::{key_to_append, read_public_key};
use crate::error::ErrorKind;

const MINE: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo me@laptop";
const OTHER: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAII+hYGyn7p6Kvd8w4z/wg4P8Z1unOVnqK5tWkomtel4t other@box";

#[test]
fn a_two_line_public_key_file_is_refused() {
    let dir = tempfile::tempdir().unwrap();
    let smuggled = format!("{MINE}\ncommand=\"/bin/sh\" {OTHER}\n");
    std::fs::write(dir.path().join("id_ed25519.pub"), smuggled).unwrap();
    let error = read_public_key(dir.path(), "~/.ssh/id_ed25519.pub").unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
}

#[test]
fn a_one_line_file_with_its_final_line_break_is_read() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("id_ed25519.pub"), format!("{MINE}\n")).unwrap();
    assert!(read_public_key(dir.path(), "~/.ssh/id_ed25519.pub").is_ok());
}

#[test]
fn a_key_whose_comment_spans_two_lines_is_never_appended() {
    // The parser keeps the second line in its comment (ssh-key `SshFormat::decode`).
    let key = PublicKey::from_openssh(&format!("{MINE}\ncommand=\"x\" {OTHER}")).unwrap();
    assert!(key_to_append("", &key).is_err());
}
