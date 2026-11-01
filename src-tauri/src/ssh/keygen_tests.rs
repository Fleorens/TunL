//! T62: an ed25519 pair is written privately, encrypted on request, listed, and never over an existing file.
use std::os::unix::fs::PermissionsExt;
use std::path::Path;

use russh::keys::{HashAlg, PrivateKey, PublicKey};

use super::keygen::{generate_ed25519, list_keys, valid_key_name};
use crate::error::ErrorKind;

fn mode(path: &Path) -> u32 {
    std::fs::metadata(path).unwrap().permissions().mode() & 0o777
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap()
}

#[test]
fn a_new_pair_is_private_and_listed() {
    let home = tempfile::tempdir().unwrap();
    let dir = home.path().join(".ssh");
    let key = generate_ed25519(&dir, "id_ed25519", "me@laptop", None).unwrap();

    assert_eq!(mode(&dir), 0o700, "a missing ~/.ssh is created private");
    assert_eq!(mode(&dir.join("id_ed25519")), 0o600);
    assert_eq!(mode(&dir.join("id_ed25519.pub")), 0o644);
    assert_eq!(key.name, "id_ed25519");
    assert_eq!(key.private_path, "~/.ssh/id_ed25519");
    assert_eq!(key.algorithm, "ssh-ed25519");
    assert_eq!(key.comment, "me@laptop");
    assert!(key.has_private);

    let public = read(&dir.join("id_ed25519.pub"));
    assert!(public.starts_with("ssh-ed25519 "));
    assert!(public.trim_end().ends_with(" me@laptop"));
    assert_eq!(key.public_key, public.trim_end());
    let private = PrivateKey::from_openssh(read(&dir.join("id_ed25519"))).unwrap();
    assert!(!private.is_encrypted());
    assert_eq!(
        private.fingerprint(HashAlg::Sha256).to_string(),
        key.fingerprint
    );
    assert_eq!(
        PublicKey::from_openssh(&public)
            .unwrap()
            .fingerprint(HashAlg::Sha256)
            .to_string(),
        key.fingerprint
    );
    assert_eq!(list_keys(&dir), vec![key]);
}

#[test]
fn a_passphrase_encrypts_the_private_key() {
    let dir = tempfile::tempdir().unwrap();
    let key = generate_ed25519(dir.path(), "work", "", Some("correct horse")).unwrap();
    let private = PrivateKey::from_openssh(read(&dir.path().join("work"))).unwrap();
    assert!(private.is_encrypted());
    assert!(private.decrypt("wrong").is_err());
    let open = private.decrypt("correct horse").unwrap();
    assert_eq!(
        open.fingerprint(HashAlg::Sha256).to_string(),
        key.fingerprint
    );

    generate_ed25519(dir.path(), "plain", "", Some("")).unwrap();
    let plain = PrivateKey::from_openssh(read(&dir.path().join("plain"))).unwrap();
    assert!(
        !plain.is_encrypted(),
        "an empty passphrase is no passphrase"
    );
}

#[test]
fn an_existing_file_is_never_overwritten() {
    let dir = tempfile::tempdir().unwrap();
    std::fs::set_permissions(dir.path(), std::fs::Permissions::from_mode(0o755)).unwrap();
    std::fs::write(dir.path().join("id_ed25519"), "mine").unwrap();
    let error = generate_ed25519(dir.path(), "id_ed25519", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert_eq!(read(&dir.path().join("id_ed25519")), "mine");
    assert!(!dir.path().join("id_ed25519.pub").exists());

    std::fs::write(dir.path().join("other.pub"), "theirs").unwrap();
    let error = generate_ed25519(dir.path(), "other", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert!(!dir.path().join("other").exists());
    assert_eq!(read(&dir.path().join("other.pub")), "theirs");
    assert_eq!(mode(dir.path()), 0o755, "an existing folder keeps its mode");
}

#[test]
fn bad_names_and_comments_are_refused_before_anything_is_written() {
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
        assert!(!valid_key_name(name), "{name:?}");
    }
    for name in ["id_ed25519", "work-2026.key", "a"] {
        assert!(valid_key_name(name), "{name:?}");
    }

    let dir = tempfile::tempdir().unwrap();
    let error = generate_ed25519(dir.path(), "../evil", "", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    let error = generate_ed25519(dir.path(), "ok", "line\nbreak", None).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert!(
        std::fs::read_dir(dir.path()).unwrap().next().is_none(),
        "nothing written"
    );
}

#[test]
fn the_list_skips_what_is_not_a_public_key() {
    let dir = tempfile::tempdir().unwrap();
    assert!(list_keys(&dir.path().join("missing")).is_empty());

    let b = generate_ed25519(dir.path(), "b", "", None).unwrap();
    generate_ed25519(dir.path(), "a", "", None).unwrap();
    std::fs::remove_file(dir.path().join("a")).unwrap();
    std::fs::write(dir.path().join("junk.pub"), "not a key").unwrap();
    std::fs::write(dir.path().join("config"), "Host *").unwrap();

    let listed = list_keys(dir.path());
    let names: Vec<&str> = listed.iter().map(|key| key.name.as_str()).collect();
    assert_eq!(names, ["a", "b"]);
    assert!(!listed[0].has_private, "a public key alone is listed");
    assert_eq!(listed[1], b);
}
