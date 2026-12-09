use crate::error::ErrorKind;

use super::edit::check_editable;

#[test]
fn plain_text_files_are_editable() {
    assert!(check_editable("notes.txt", b"hello\n").is_ok());
    assert!(check_editable("script.sh", b"#!/bin/sh\n").is_ok());
    assert!(check_editable("Makefile", b"all:\n\ttrue\n").is_ok());
    assert!(check_editable("empty.txt", b"").is_ok());
}

#[test]
fn runnable_extensions_are_refused() {
    let error = check_editable("setup.exe", b"just text bytes").unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert_eq!(
        error.message,
        "this file type would run instead of opening in an editor"
    );
    // The extension is compared case-insensitively, whatever the content.
    assert!(check_editable("App.DESKTOP", b"text").is_err());
    assert!(check_editable("x.jar", b"text").is_err());
}

#[test]
fn binary_content_is_refused() {
    let error = check_editable("tool", b"ELF\x01\x02\x00\x03").unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    assert_eq!(error.message, "this is not a text file");
}
