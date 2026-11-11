//! T67 against the podman target: in a folder upload, a file and its `.part` twin both keep their names, and no
//! temporary file is left. `npm run test:ssh`.
#![cfg(feature = "test-env")]

mod support;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use russh_sftp::client::SftpSession;
use support::{TestEnv, context, respond};
use tokio_util::sync::CancellationToken;
use tunl_lib::prompts::PromptBroker;
use tunl_lib::secrets::{SecretKind, SecretStore, SecretValue};
use tunl_lib::sessions::{SessionEvent, SessionSink};
use tunl_lib::sftp::ops;
use tunl_lib::sftp::session::open_sftp;
use tunl_lib::sftp::transfer::{TransferEvent, TransferSink};
use tunl_lib::sftp::tree::upload_dir;
use tunl_lib::ssh::auth::AuthPlan;
use tunl_lib::ssh::link::{SshLink, establish};
use tunl_lib::ssh::session::SshTarget;
use uuid::Uuid;

struct Quiet;

impl SessionSink for Quiet {
    fn event(&self, _event: SessionEvent) {}
    fn output(&self, _bytes: Vec<u8>) {}
}

#[derive(Default)]
struct Events(Mutex<Vec<TransferEvent>>);

impl TransferSink for Events {
    fn event(&self, event: TransferEvent) {
        self.0.lock().unwrap().push(event);
    }
}

impl Events {
    fn all(&self) -> Vec<TransferEvent> {
        self.0.lock().unwrap().clone()
    }
}

/// A link to the target, its SFTP session, and a fresh remote directory.
async fn sftp(env: &TestEnv, dir: &Path) -> (SshLink, SftpSession, String) {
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
    let base = format!("/tmp/tunl-up-names-{}", Uuid::new_v4());
    ops::mkdir(&sftp, &base).await.unwrap();
    (link, sftp, base)
}

/// `<root>/twins/{f0, f0.part, … f7, f7.part}`. The pairs are created in both orders, so that at least one
/// `.part` twin is read before its plain file whatever order the file system lists a folder in.
fn twin_tree(root: &Path) -> PathBuf {
    let top = root.join("twins");
    std::fs::create_dir_all(&top).unwrap();
    for n in 0..8 {
        let plain = top.join(format!("f{n}"));
        let part = top.join(format!("f{n}.part"));
        if n % 2 == 0 {
            std::fs::write(&plain, format!("plain {n}")).unwrap();
            std::fs::write(&part, format!("part {n}")).unwrap();
        } else {
            std::fs::write(&part, format!("part {n}")).unwrap();
            std::fs::write(&plain, format!("plain {n}")).unwrap();
        }
    }
    top
}

#[tokio::test]
async fn a_file_and_its_part_twin_both_keep_their_names() {
    let env = TestEnv::load();
    let dir = tempfile::tempdir().unwrap();
    let (link, sftp, base) = sftp(&env, dir.path()).await;
    let local = tempfile::tempdir().unwrap();
    let twins = twin_tree(local.path());

    let events = Events::default();
    upload_dir(&sftp, &twins, &base, CancellationToken::new(), &events).await;

    assert_eq!(
        events.all().last(),
        Some(&TransferEvent::Done {
            path: format!("{base}/twins")
        })
    );
    let mut names: Vec<String> = ops::list(&sftp, &format!("{base}/twins"))
        .await
        .unwrap()
        .into_iter()
        .map(|entry| entry.name)
        .collect();
    names.sort();
    let mut expected: Vec<String> = (0..8)
        .flat_map(|n| [format!("f{n}"), format!("f{n}.part")])
        .collect();
    expected.sort();
    assert_eq!(
        names, expected,
        "every file keeps its name, nothing is left"
    );
    for n in 0..8 {
        assert_eq!(
            sftp.read(format!("{base}/twins/f{n}")).await.unwrap(),
            format!("plain {n}").into_bytes()
        );
        assert_eq!(
            sftp.read(format!("{base}/twins/f{n}.part")).await.unwrap(),
            format!("part {n}").into_bytes()
        );
    }
    link.disconnect().await;
}
