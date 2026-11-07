# 02 — Architecture decisions

Each decision is **final**. The code agent does not question it.
If he thinks a decision is blocking, he flags it in his report, without working around it.

---

## D01 — Tauri 2 + Rust + web interface

**Decision.** Tauri 2 (WebKitGTK 4.1) with a Rust backend and a React interface.

**Why.**
- Total design freedom : the app looks the same under KDE, GNOME and the rest.
- Rust handles the network and secrets with mature libraries (russh, oo7).
- Light package (no embedded Chromium, unlike Electron).
- Web + TypeScript is the area where a local code model is most reliable.

**Rejected.**
- GTK4 / libadwaita (GNOME look under Plasma, and gtk-rs is hard for a small model).
- Qt6 / QML + Kirigami (QML poorly mastered by the models, terminal hard to integrate).
- Electron (heavy).
- Python (rejected by Florian).

**Consequence.** WebKitGTK is not Chromium. We test the UI in the real Tauri window, not only in Firefox.
On some NVIDIA GPUs, WebKitGTK displays a white window : the `WEBKIT_DISABLE_DMABUF_RENDERER=1` variable is documented in the README (T39).

## D02 — React 19 + shadcn/ui (style `radix-nova`, Radix primitives)

**Why.** It's the most represented ecosystem in the training of models. shadcn provides accessible and beautiful components, copied into the repository, therefore modifiable. Radix rather than Base UI : the models write `asChild` by reflex, which breaks with Base UI.

**Rejected.** Svelte 5 (runes confusion / Svelte 4 among the models), SolidJS (little training data).

## D03 — Native SSH with russh, without the `ssh` binary

**Why.**
- Complete control : visible steps, prompts in the UI, password injected from the keyring.
- SFTP on the same stack.
- The jump is done via `direct-tcpip`.
- No need for `flatpak-spawn --host` in Flatpak.

**Assumed trade-off.** No `ProxyCommand`, no `ControlMaster`, no GSSAPI/Kerberos, no FIDO keys (`sk-*`) in v1. The import of `~/.ssh/config` flags these options as ignored instead of omitting them.

## D04 — RDP : FreeRDP 3 in its own window in v1

**Why.** Displaying the remote desktop *in* the app means integrating FreeRDP (C) or IronRDP (Rust), decoding and displaying a video stream, and handling keyboard, mouse and clipboard. It's the riskiest part of the project, out of reach of a local model.

**v1.** TunL drives `sdl-freerdp` : credentials via `/args-from:stdin`, options from the connection form, tunnel via bastion, process tracking.
The SDL client displays its own dialogs (certificate, errors), which is fine.

**v2 considered.** IronRDP 0.17 integrated, displayed in a `<canvas>`.

## D05 — Keyring via `oo7`

**Why.** oo7 speaks Secret Service outside the sandbox. In Flatpak, it switches to the Secret portal, exposing nothing to other apps. At Florian's, `org.freedesktop.secrets` is served by `ksecretd` (KWallet), verified. Asynchronous API, consistent with tokio.

**Rule.** The frontend can **write**, **test its presence** and **delete** a secret, never **read** it.

## D06 — JSON files rather than SQLite

**Why.** A few hundred connections at most. Readable, back-up-able, versionable by the user, easy to export. Atomic write + `.bak`.

**Review if** we add a session history or browsable logs (v2).

## D07 — Shared types via `ts-rs`, not `tauri-specta`

**Why.** ts-rs 12 is stable. tauri-specta is at `2.0.0-rc.25` and its API changes from one RC to the next.
The `invoke` wrappers are written by hand in `lib/ipc.ts`, typed by the generated bindings.

**Mandatory setting** (`src-tauri/.cargo/config.toml`) :
- `TS_RS_EXPORT_DIR = ../src/bindings` ;
- `TS_RS_LARGE_INT = "number"`, else the `i64` become `bigint`s, which JSON does not produce.

## D08 — Biome for linting and formatting the frontend

**Why.** One fast tool, one config. The Vite template offers `oxlint`, which we remove. `oxfmt` is still at 0.x.

## D09 — TypeScript 6, not 7

**Why.** TypeScript 7 (native compiler) is out, but the official Vite 8 template still sets `~6.0`, and part of the tooling depends on the TS 6 JS API.

**Review when** `create-vite` moves to 7.

## D10 — `known_hosts` specific to TunL + reading of `~/.ssh/known_hosts`

**Why.** We don't modify the user's OpenSSH files. We read `~/.ssh/known_hosts` to avoid re-asking for a trust already granted. Any new trust is written in TunL's file.

## D11 — One SSH connection per tab

**Why.** Simplicity, failure isolation. Sharing (one link for shell + SFTP) will come in v2 if needed.

## D12 — Shell-compatible shortcuts

**Why.** `Ctrl+W`, `Ctrl+K`, `Ctrl+R`… belong to the remote shell. The app's shortcuts use `Ctrl+Shift+…`, `Ctrl+PageUp/PageDown`, `Alt+1..9` and `Ctrl+,`. Full table in `03-design.md` §8.

## D13 — Native window decorations in v1

**Why.** A custom title bar under Linux requires re-implementing moving, resizing by the edges, menus and double-click, with differences between KDE and GNOME under Wayland.
v1 keeps the native bar and refines the internal toolbar. A custom bar is an option (T35), with automatic return to native decorations.
T35 files it under Settings › Appearance › Title bar (default : System) ; the top bar then becomes the title bar, and `TUNL_TITLEBAR=native` forces the system bar regardless of what the setting says.

## D14 — Identifier and name

- GitHub repository : **`Fleorens/TunL`** (confirmed by Florian on 2026-09-26) → `https://github.com/Fleorens/TunL`.
- App identifier (Tauri, Flatpak, D-Bus) : `io.github.fleorens.TunL`, derived from the repository (Flathub requirement).
- Displayed name : **TunL**. Binary and package : `tunl`.

## D15 — License

**GPL-3.0-or-later**, confirmed by Florian on 2026-09-26. It's the usage of Linux desktop apps, compatible with Flathub and with the dependencies (MIT / Apache-2.0).
The manifests (`package.json`, `Cargo.toml`, `tauri.conf.json`) declare it from T01. The `LICENSE` file (full text of GPL v3) is added in T39.

## D16 — Tauri 2.12

Tauri goes from 2.11 to 2.12 (runtime, `tauri-build` 2.7, `@tauri-apps/api` 2.12), valid by Florian on 2026-10-11.
The `opener` and `clipboard-manager` plugins added in T20 require it (`@tauri-apps/plugin-clipboard-manager` requires `@tauri-apps/api` ^2.12). The stack of `AGENTS.md` and `docs/01-architecture.md` §2 are aligned.

## D17 — An edited remote file is rewritten in place

Adopted on 2026-10-30, when writing T57. On every local save, the remote file is opened for writing with truncation and rewritten, after verifying that its size and date have not changed since the last read.
No `.part` renamed over it : in SFTP v3, OpenSSH refuses a `rename` to an existing file (it would need the `posix-rename@openssh.com` extension, which russh-sftp does not expose), and deleting then replacing the file would lose its permissions, its owner, its hard links and its SELinux context (a configuration file at `0600` would end up at `0644`).
The cost : a cut mid-write leaves a truncated file on the server. The local copy stays intact, and the next save resends the whole file.
