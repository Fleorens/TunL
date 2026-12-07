// Prevents an extra console window on Windows release builds. No effect on Linux.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    prefer_x11_on_wayland();
    tunl_lib::run();
}

/// Under a Wayland session, WebKitGTK sends a typed word twice to the terminal (`apt update`
/// becomes `apt apt update`, seen on KDE Plasma on 2026-12-08); through XWayland it does not.
/// So TunL runs under X11 when XWayland is there (`DISPLAY` set) and the user has not chosen
/// a GDK backend. A Flatpak under Wayland has no `DISPLAY` (`fallback-x11`) and stays on Wayland.
#[cfg(target_os = "linux")]
fn prefer_x11_on_wayland() {
    use std::env::var_os;
    let wayland = var_os("WAYLAND_DISPLAY").is_some();
    if wayland && var_os("DISPLAY").is_some() && var_os("GDK_BACKEND").is_none() {
        // SAFETY: first statement of `main`, before any thread exists: nothing else reads or
        // writes the environment at the same time.
        unsafe { std::env::set_var("GDK_BACKEND", "x11") };
    }
}

#[cfg(not(target_os = "linux"))]
fn prefer_x11_on_wayland() {}
