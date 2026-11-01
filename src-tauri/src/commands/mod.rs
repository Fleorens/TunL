pub mod app;
pub mod connections;
pub mod edit;
pub mod exchange;
pub mod groups;
pub mod import;
pub mod keys;
pub mod probe;
pub mod prompts;
pub mod rdp;
pub mod secrets;
pub mod settings;
pub mod sftp;
pub mod snippets;
pub mod ssh;
pub mod store;
pub mod tabs;
pub mod transfer;
pub mod wol;

#[cfg(test)]
mod ipc_known_hosts_tests;
#[cfg(test)]
mod ipc_prompts_tests;
#[cfg(test)]
mod ipc_snippets_tests;
#[cfg(test)]
mod ipc_tabs_tests;

#[cfg(test)]
mod ipc_probe_tests;

#[cfg(test)]
mod ipc_rdp_tests;

#[cfg(test)]
mod ipc_rdp_quick_tests;

#[cfg(test)]
mod ipc_sftp_tests;

#[cfg(test)]
mod ipc_wol_tests;

#[cfg(test)]
mod ipc_tests;

#[cfg(test)]
mod ipc_import_tests;

#[cfg(test)]
mod ipc_keys_tests;

#[cfg(test)]
mod ipc_key_install_tests;

#[cfg(test)]
mod ipc_ssh_tests;

#[cfg(test)]
mod ipc_transfer_tests;

#[cfg(test)]
mod ipc_exchange_tests;

#[cfg(test)]
mod ipc_window_tests;

#[cfg(test)]
mod ipc_ack_tests;

#[cfg(test)]
mod ipc_edit_tests;
