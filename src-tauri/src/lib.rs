pub mod clock;
pub mod commands;
pub mod error;
pub mod import;
pub mod model;
pub mod paths;
pub mod probe;
pub mod prompts;
pub mod rdp;
pub mod secrets;
pub mod sessions;
pub mod sftp;
pub mod ssh;
pub mod state;
pub mod store;
pub mod window_chrome;
pub mod wol;

use std::time::Duration;

use tauri::{Emitter, Manager, webview::PageLoadEvent};

use crate::paths::AppPaths;
use crate::secrets::SecretStore;
use crate::state::AppState;

/// How long quitting waits for the tracked tasks to end before giving up (T69).
const SHUTDOWN_DELAY: Duration = Duration::from_secs(2);

#[cfg(test)]
mod probe_dedup_tests;
#[cfg(test)]
mod probe_tests;
#[cfg(test)]
mod prompts_tests;
#[cfg(test)]
mod reload_tests;
#[cfg(test)]
mod secrets_tests;
#[cfg(test)]
mod sessions_tests;
#[cfg(test)]
mod shutdown_tests;
#[cfg(test)]
mod window_chrome_tests;
#[cfg(test)]
mod wol_tests;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let log_level = if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    };

    let app = tauri::Builder::default()
        // Must stay the first plugin: a second launch focuses the running window instead.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            focus_main_window(app);
        }))
        .plugin(
            tauri_plugin_log::Builder::default()
                .level(log_level)
                .build(),
        )
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let paths = AppPaths::resolve(app.handle())?;
            paths.ensure_created()?;
            // Clear the private edit folder left by a crashed session (T57). A missing one is nothing to clear.
            if let Some(edit_dir) = &paths.edit_dir
                && let Err(error) = crate::sftp::edit::clear_edits(edit_dir)
            {
                log::warn!("could not clear the edit folder: {error}");
            }
            log::info!(
                "TunL {} starting (config: {})",
                app.package_info().version,
                paths.config_dir.display()
            );
            let now_ms = clock::now_ms();
            let state = match AppState::from_disk(&paths, now_ms, SecretStore::keyring()) {
                Ok(state) => state,
                Err(error) => {
                    // `from_disk` already logged why; surface it so a broken launch is not silent.
                    log::error!("TunL could not start its backend: {error}");
                    AppState::blocked(&paths, now_ms, error, SecretStore::keyring())
                }
            };
            // The prompt emitter forwards each request to the UI as a global event. A clone is kept
            // before `manage` consumes `state`, and the handle is 'static so the emitter outlives setup.
            let prompts = state.prompts.clone();
            let handle = app.handle().clone();
            prompts.set_emitter(Box::new(move |request| {
                if let Err(error) = handle.emit(crate::prompts::PROMPT_EVENT, request) {
                    log::warn!("cannot emit prompt event: {error}");
                }
            }));
            app.manage(state);
            // Apply the saved title bar before the window shows, if we can reach it (T35). The frontend
            // applies it again on load, so a window created too early is not stuck without a way out.
            if let Some(window) = app.get_webview_window("main") {
                let title_bar = app
                    .state::<AppState>()
                    .settings
                    .try_read()
                    .map(|guard| guard.ui.title_bar)
                    .unwrap_or_default();
                let chrome = window_chrome::apply_title_bar(&window, title_bar);
                log::info!("title bar: {chrome:?}");
            }
            Ok(())
        })
        // On reload (F5, inspecteur, Vite dev), end what the old page was running so nothing lingers.
        .on_page_load(|webview, payload| {
            if let PageLoadEvent::Started = payload.event() {
                // The very first load has no state yet; `try_state` returns `None` and we skip.
                if let Some(state) = webview.try_state::<AppState>() {
                    let count = state.end_all_sessions();
                    if count > 0 {
                        log::info!("page reloaded, ended {count} session(s)");
                    }
                }
            }
        })
        .invoke_handler(invoke_handler())
        .build(tauri::generate_context!())
        // project-rules: allow no-panic-in-app-code — run() has no caller to hand an error to
        .expect("error while running TunL");
    // On quit, end what the page was running and wait for the tracked tasks to finish (T69).
    app.run(|handle, event| {
        if let tauri::RunEvent::Exit = event
            && let Some(state) = handle.try_state::<AppState>()
        {
            tauri::async_runtime::block_on(state.shutdown(SHUTDOWN_DELAY));
        }
    });
}

/// Every command of the app. Generic over the runtime so `commands/ipc_tests.rs` can drive it with `MockRuntime`.
pub fn invoke_handler<R: tauri::Runtime>()
-> impl Fn(tauri::ipc::Invoke<R>) -> bool + Send + Sync + 'static {
    tauri::generate_handler![
        commands::app::app_info,
        commands::store::store_load,
        commands::store::connection_templates,
        commands::exchange::store_export,
        commands::exchange::store_import,
        commands::connections::connection_create,
        commands::connections::connection_update,
        commands::connections::connection_duplicate,
        commands::connections::connection_delete,
        commands::connections::connection_set_favorite,
        commands::connections::connection_touch,
        commands::groups::group_create,
        commands::groups::group_update,
        commands::groups::group_delete,
        commands::groups::group_reorder,
        commands::settings::settings_get,
        commands::settings::settings_update,
        commands::snippets::snippets_list,
        commands::snippets::snippet_create,
        commands::snippets::snippet_update,
        commands::snippets::snippet_delete,
        commands::tabs::tabs_load,
        commands::tabs::tabs_save,
        commands::import::import_ssh_config_preview,
        commands::import::import_ssh_config_apply,
        commands::prompts::prompt_answer,
        commands::prompts::known_host_remove,
        commands::prompts::known_hosts_list,
        commands::probe::probe_check,
        commands::ssh::ssh_open,
        commands::ssh::ssh_write,
        commands::ssh::ssh_resize,
        commands::ssh::ssh_ack,
        commands::ssh::session_close,
        commands::sftp::sftp_open,
        commands::sftp::sftp_realpath,
        commands::sftp::sftp_list,
        commands::sftp::sftp_mkdir,
        commands::sftp::sftp_rename,
        commands::sftp::sftp_count,
        commands::sftp::sftp_remove,
        commands::sftp::sftp_chmod,
        commands::sftp::sftp_install_key,
        commands::transfer::sftp_download,
        commands::transfer::sftp_upload,
        commands::transfer::transfer_cancel,
        commands::edit::sftp_edit,
        commands::edit::sftp_edit_resolve,
        commands::secrets::secret_set,
        commands::secrets::secret_has,
        commands::secrets::secret_delete,
        commands::keys::ssh_keys_list,
        commands::keys::ssh_key_generate,
        commands::rdp::rdp_detect,
        commands::rdp::rdp_open,
        commands::rdp::rdp_open_quick,
        commands::wol::wol_wake,
        window_chrome::window_apply_title_bar,
    ]
}

fn focus_main_window(app: &tauri::AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        log::warn!("second launch: main window not found");
        return;
    };
    if let Err(error) = window.unminimize() {
        log::warn!("cannot unminimize the main window: {error}");
    }
    if let Err(error) = window.set_focus() {
        log::warn!("cannot focus the main window: {error}");
    }
}
