//! T62b: the key line to append to `authorized_keys`, and the only public keys TunL agrees to read.
use russh::keys::PublicKey;

use super::authorized_keys::{key_to_append, read_public_key};
use crate::error::ErrorKind;

const MINE: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo me@laptop";
const DATA: &str = "AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo";
const OTHER: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAII+hYGyn7p6Kvd8w4z/wg4P8Z1unOVnqK5tWkomtel4t other@box";

fn mine() -> PublicKey {
    PublicKey::from_openssh(MINE).unwrap()
}

#[test]
fn a_new_key_goes_on_its_own_line() {
    assert_eq!(
        key_to_append("", &mine()).unwrap(),
        Some(format!("{MINE}\n"))
    );
    assert_eq!(
        key_to_append(&format!("{OTHER}\n"), &mine()).unwrap(),
        Some(format!("{MINE}\n"))
    );
    assert_eq!(
        key_to_append(OTHER, &mine()).unwrap(),
        Some(format!("\n{MINE}\n")),
        "a file without a final line break gets one first"
    );
}

#[test]
fn the_same_key_is_found_whatever_its_options_or_comment() {
    for existing in [
        format!("{MINE}\n"),
        format!("{OTHER}\nssh-ed25519 {DATA} renamed@elsewhere\n"),
        format!("from=\"10.0.0.0/8\",no-pty ssh-ed25519 {DATA}\n"),
        format!("command=\"echo hi\" ssh-ed25519 {DATA} x\n"),
        format!("\n   ssh-ed25519 {DATA}"),
    ] {
        assert_eq!(
            key_to_append(&existing, &mine()).unwrap(),
            None,
            "{existing:?}"
        );
    }
    assert_eq!(
        key_to_append(&format!("# {MINE}\n"), &mine()).unwrap(),
        Some(format!("{MINE}\n")),
        "a commented-out line does not count"
    );
}

#[test]
fn only_a_public_key_of_the_ssh_folder_is_read() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::write(dir.path().join("id_ed25519.pub"), format!("{MINE}\n")).unwrap();
    std::fs::write(dir.path().join("id_ed25519"), "PRIVATE KEY BYTES").unwrap();
    std::fs::write(dir.path().join("junk.pub"), "PRIVATE KEY BYTES").unwrap();
    assert_eq!(
        read_public_key(dir.path(), "~/.ssh/id_ed25519.pub").unwrap(),
        mine()
    );

    for path in [
        "~/.ssh/id_ed25519",
        "~/.ssh/../.ssh/id_ed25519.pub",
        "/etc/ssh/ssh_host_ed25519_key.pub",
        "id_ed25519.pub",
        "~/.ssh/junk.pub",
    ] {
        let error = read_public_key(dir.path(), path).unwrap_err();
        assert_eq!(error.kind, ErrorKind::Validation, "{path}");
        assert!(!error.message.contains("PRIVATE"), "{}", error.message);
    }
    let error = read_public_key(dir.path(), "~/.ssh/missing.pub").unwrap_err();
    assert_eq!(error.kind, ErrorKind::NotFound);
}
