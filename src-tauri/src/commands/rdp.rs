//! The `rdp_detect`, `rdp_open` and `rdp_open_quick` commands (this sheet).
//!
//! `rdp_detect` reports the FreeRDP 3 client TunL would launch with. `rdp_open` opens an RDP tab on a
//! stored connection: it resolves the connection and the client, reads the password from the vault,
//! registers the tab, and runs it in the background (answering at once, like `sftp_open`).
//! `rdp_open_quick` does the same on an address typed on the fly (T63): no saved connection, no password,
//! no wake, no bastion. Both share `spawn_rdp` (register, run, clean up).
use std::future::Future;
use std::sync::Arc;

use tauri::State;
use tauri::ipc::Channel;
use tokio::sync::mpsc;
use tokio_util::sync::CancellationToken;
use uuid::Uuid;

use crate::commands::sftp::EventSink;
use crate::error::AppResult;
use crate::rdp::args::RdpCredentials;
use crate::rdp::detect::{RdpClient, VERSION_TIMEOUT, detect};
use crate::rdp::session::{RdpRun, resolve_quick_rdp, resolve_rdp, run_rdp_session};
use crate::secrets::SecretKind;
use crate::sessions::{SessionEvent, SessionHandle, SessionSink};
use crate::ssh::session::default_username;
use crate::state::AppState;
use crate::wol::{WAKE_POLL_INTERVAL, run_wake_step, wake_target};

/// Find the FreeRDP 3 client, from the forced path in the settings or the `PATH`.
#[tauri::command]
pub async fn rdp_detect(state: State<'_, AppState>) -> AppResult<RdpClient> {
    let settings = state.get_settings().await;
    // The `PATH` of the process; empty when it is not set.
    let path_var = std::env::var_os("PATH").unwrap_or_default();
    detect(
        settings.rdp.client_path.as_deref(),
        &path_var,
        VERSION_TIMEOUT,
    )
    .await
}

/// Open an RDP tab against a stored connection (this sheet).
///
/// Resolve the connection and the client, read the password, then register and run the tab (see
/// `spawn_rdp`).
#[tauri::command]
pub async fn rdp_open(
    state: State<'_, AppState>,
    session_id: Uuid,
    connection_id: Uuid,
    on_event: Channel<SessionEvent>,
) -> AppResult<()> {
    let settings = state.get_settings().await;
    let store = state.read_store().await?;

    // The connection must exist and be RDP; the client must be a FreeRDP 3 binary. These errors come
    // back at once, before anything starts.
    let connection = store.connections.iter().find(|c| c.id == connection_id);
    let target = resolve_rdp(
        connection_id,
        &store,
        &settings.ssh,
        default_username().as_deref(),
    )?;
    let client = detect(
        settings.rdp.client_path.as_deref(),
        &std::env::var_os("PATH").unwrap_or_default(),
        VERSION_TIMEOUT,
    )
    .await?;

    // The password from the vault is not fatal: an error is logged by kind only, and FreeRDP will ask
    // in its own window (S2).
    let password = match state.secrets.get(connection_id, SecretKind::Password).await {
        Ok(password) => password,
        Err(error) => {
            log::warn!("cannot read the RDP password: {:?}", error.kind);
            None
        }
    };

    // A direct connection that asked to be woken first (T29); never behind a bastion.
    let wake = connection.and_then(wake_target);
    // Everything the spawned task needs, cloned out of `state` before the command returns.
    let ctx = state.ssh_context();

    spawn_rdp(
        session_id,
        &state,
        on_event,
        move |sink, cancel| async move {
            // Wake first, and only connect when it finished (a failure or a closed tab stops here).
            let woke = match wake {
                Some(wake) => {
                    run_wake_step(&wake, WAKE_POLL_INTERVAL, cancel.clone(), &*sink).await
                }
                None => true,
            };
            if woke {
                // Build the credentials before moving `target` into the run (it needs the user).
                let credentials = RdpCredentials {
                    username: target.username.clone(),
                    password,
                };
                run_rdp_session(
                    ctx,
                    RdpRun {
                        id: session_id,
                        target,
                        credentials,
                        client: client.path.into(),
                        cancel,
                    },
                    sink,
                )
                .await;
            }
        },
    )
}

/// Register the tab, run it in the background, and clean up when it ends (common to `rdp_open` and
/// `rdp_open_quick`, this sheet).
///
/// An RDP tab receives no keystrokes: one channel whose receiver is never read. The `run` closure does
/// the session itself — the optional wake of a saved connection, then `run_rdp_session` — so the direct
/// run of a quick target and the wake of a saved one stay in their own commands.
fn spawn_rdp<F, Fut>(
    session_id: Uuid,
    state: &State<'_, AppState>,
    on_event: Channel<SessionEvent>,
    run: F,
) -> AppResult<()>
where
    F: FnOnce(Arc<dyn SessionSink>, CancellationToken) -> Fut + Send + 'static,
    Fut: Future<Output = ()> + Send + 'static,
{
    // The tab's cancel token, so it can be ended.
    let (input, _output) = mpsc::unbounded_channel::<crate::sessions::ShellInput>();
    let cancel = CancellationToken::new();
    state.sessions.insert(
        session_id,
        SessionHandle {
            cancel: cancel.clone(),
            input,
        },
    )?;

    // Everything the spawned task needs, cloned out of `state` before the command returns.
    let sessions = state.sessions.clone();
    let prompts = state.prompts.clone();
    // A second clone so `track` borrows it while the block moves `sessions` (T69).
    let registry = state.sessions.clone();
    let sink: Arc<dyn SessionSink> = Arc::new(EventSink { on_event });

    tauri::async_runtime::spawn(registry.track(async move {
        run(sink, cancel).await;
        sessions.remove(session_id);
        prompts.cancel_session(session_id);
    }));

    Ok(())
}

/// Open an RDP tab on an address typed on the fly (T63): no saved connection, no password (FreeRDP asks
/// in its own window), no wake, no bastion. The address is checked before the client is looked for.
#[tauri::command]
pub async fn rdp_open_quick(
    state: State<'_, AppState>,
    session_id: Uuid,
    host: String,
    port: u16,
    username: Option<String>,
    on_event: Channel<SessionEvent>,
) -> AppResult<()> {
    let settings = state.get_settings().await;
    let store = state.read_store().await?;

    // The address must be a valid target (host, port, user): refused at once, before the client is
    // looked for (S5).
    let target = resolve_quick_rdp(&host, port, username.as_deref(), &store)?;
    let client = detect(
        settings.rdp.client_path.as_deref(),
        &std::env::var_os("PATH").unwrap_or_default(),
        VERSION_TIMEOUT,
    )
    .await?;

    // FreeRDP gets the user as validated and trimmed by `resolve_quick_rdp`, not the raw argument.
    let username = target.username.clone();
    // Everything the spawned task needs, cloned out of `state` before the command returns.
    let ctx = state.ssh_context();

    spawn_rdp(
        session_id,
        &state,
        on_event,
        move |sink, cancel| async move {
            run_rdp_session(
                ctx,
                RdpRun {
                    id: session_id,
                    target,
                    credentials: RdpCredentials {
                        username,
                        password: None,
                    },
                    client: client.path.into(),
                    cancel,
                },
                sink,
            )
            .await;
        },
    )
}
