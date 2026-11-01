//! T62b against the podman target: a public key is installed like `ssh-copy-id`, once, in a private folder,
//! without touching the lines or modes already there. A fresh remote folder plays the home. `npm run test:ssh`.
#![cfg(feature = "test-env")]

mod support;

use std::sync::Arc;
use std::time::Duration;

use russh::keys::PublicKey;
use russh_sftp::client::SftpSession;
use support::{TestEnv, context, respond};
use tokio::io::AsyncWriteExt;
use tokio_util::sync::CancellationToken;
use tunl_lib::prompts::PromptBroker;
use tunl_lib::secrets::{SecretKind, SecretStore, SecretValue};
use tunl_lib::sessions::{SessionEvent, SessionSink};
use tunl_lib::sftp::authorized_keys::{KeyInstall, install_public_key};
use tunl_lib::sftp::ops;
use tunl_lib::sftp::session::open_sftp;
use tunl_lib::ssh::auth::AuthPlan;
use tunl_lib::ssh::link::{SshLink, establish};
use tunl_lib::ssh::session::SshTarget;
use uuid::Uuid;

const MINE: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIEueZyTjYHbXIhRt/LhnrWXWmV1oGTyWR7DqqRrP8jVo me@laptop";
const OTHER: &str =
    "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAII+hYGyn7p6Kvd8w4z/wg4P8Z1unOVnqK5tWkomtel4t other@box";

struct Quiet;

impl SessionSink for Quiet {
    fn event(&self, _event: SessionEvent) {}
    fn output(&self, _bytes: Vec<u8>) {}
}

/// A link to the target, its SFTP session, and a fresh remote folder to play the home.
async fn sftp(env: &TestEnv, dir: &std::path::Path) -> (SshLink, SftpSession, String) {
    let target = SshTarget {
        connection_id: Some(Uuid::new_v4()),
        connection_name: "target".into(),
        host: env.host("target"),
        port: env.port("target"),
        username: env.user(),
        plan: AuthPlan::Password,
        connect_timeout: Duration::from_secs(5),
        keepalive_secs: 15,
        jump_hosts: Vec::new(),
    };
    let secrets = SecretStore::memory();
    secrets
        .set(
            target.connection_id.unwrap(),
            "target",
            SecretKind::Password,
            &SecretValue::new(env.password()),
        )
        .await
        .unwrap();
    let broker = Arc::new(PromptBroker::new());
    respond(&broker, vec![]);
    let ctx = context(env, dir, broker, secrets);
    let link = establish(
        &ctx,
        &target,
        Uuid::new_v4(),
        CancellationToken::new(),
        &Quiet,
    )
    .await
    .expect("a link to the target");
    let sftp = open_sftp(&link.target).await.unwrap();
    let home = format!("/tmp/tunl-keys-{}", Uuid::new_v4());
    ops::mkdir(&sftp, &home).await.unwrap();
    (link, sftp, home)
}

async fn mode(sftp: &SftpSession, path: &str) -> u32 {
    sftp.metadata(path.to_string())
        .await
        .unwrap()
        .permissions
        .unwrap()
        & 0o777
}

#[tokio::test]
async fn a_key_is_installed_once_in_a_private_folder() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, home) = sftp(&env, dir.path()).await;
    let key = PublicKey::from_openssh(MINE).unwrap();
    let folder = format!("{home}/.ssh");
    let file = format!("{folder}/authorized_keys");

    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::Added
    );
    assert_eq!(mode(&sftp, &folder).await, 0o700);
    assert_eq!(mode(&sftp, &file).await, 0o600);
    assert_eq!(
        sftp.read(file.clone()).await.unwrap(),
        format!("{MINE}\n").into_bytes()
    );

    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::AlreadyPresent
    );
    assert_eq!(
        sftp.read(file).await.unwrap(),
        format!("{MINE}\n").into_bytes()
    );
    ops::remove(&sftp, &home).await.unwrap();
    link.disconnect().await;
}

#[tokio::test]
async fn the_lines_and_modes_already_there_are_kept() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, home) = sftp(&env, dir.path()).await;
    let folder = format!("{home}/.ssh");
    let file = format!("{folder}/authorized_keys");
    ops::mkdir(&sftp, &folder).await.unwrap();
    ops::chmod(&sftp, &folder, 0o750).await.unwrap();
    let mut existing = sftp.create(file.clone()).await.unwrap();
    existing.write_all(OTHER.as_bytes()).await.unwrap();
    existing.shutdown().await.unwrap();
    ops::chmod(&sftp, &file, 0o640).await.unwrap();

    let key = PublicKey::from_openssh(MINE).unwrap();
    assert_eq!(
        install_public_key(&sftp, &home, &key).await.unwrap(),
        KeyInstall::Added
    );
    assert_eq!(
        sftp.read(file.clone()).await.unwrap(),
        format!("{OTHER}\n{MINE}\n").into_bytes()
    );
    assert_eq!(
        mode(&sftp, &folder).await,
        0o750,
        "an existing folder keeps its mode"
    );
    assert_eq!(
        mode(&sftp, &file).await,
        0o640,
        "an existing file keeps its mode"
    );
    ops::remove(&sftp, &home).await.unwrap();
    link.disconnect().await;
}
