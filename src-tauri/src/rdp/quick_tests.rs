//! T63: a quick RDP target is direct, with the default settings, and checked like a saved connection.
use super::session::resolve_quick_rdp;
use crate::error::ErrorKind;
use crate::model::RdpSettings;
use crate::store::Store;

#[test]
fn a_quick_target_is_direct_with_the_default_settings() {
    let store = Store::default();
    let target = resolve_quick_rdp("10.0.0.9", 3389, Some("admin"), &store).unwrap();
    assert_eq!(target.host, "10.0.0.9");
    assert_eq!(target.port, 3389);
    assert_eq!(target.username.as_deref(), Some("admin"));
    assert_eq!(target.name, "admin@10.0.0.9");
    assert_eq!(target.settings, RdpSettings::default());
    assert!(target.via.is_none());

    let bare = resolve_quick_rdp("win-02", 3390, None, &store).unwrap();
    assert_eq!(bare.name, "win-02:3390");
    assert_eq!(bare.username, None);
}

#[test]
fn a_bad_address_is_refused() {
    let store = Store::default();
    for host in ["", "bad host", "a\nb", "/v:evil"] {
        let error = resolve_quick_rdp(host, 3389, None, &store).unwrap_err();
        assert_eq!(error.kind, ErrorKind::Validation, "{host:?}");
    }
    let error = resolve_quick_rdp("10.0.0.9", 0, None, &store).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
    let error = resolve_quick_rdp("10.0.0.9", 3389, Some("ad\nmin"), &store).unwrap_err();
    assert_eq!(error.kind, ErrorKind::Validation);
}
