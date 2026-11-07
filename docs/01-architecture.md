# 01 — Technical architecture

> Versions checked on the registries (npm, crates.io) and compiled together on the dev machine on **2026-09-26**.
> Tauri moved to **2.12** (runtime, `tauri-build` 2.7, `@tauri-apps/api`) on 2026-10-11 with the `opener` and `clipboard-manager` plugins (T20), validated by Florian.
> Do not change a major version, do not add a dependency unless a task sheet asks for it.

## 1. Overview

```
┌──────────────────────── Fenêtre TunL (WebKitGTK 4.1) ──────────────────────────┐
│ React 19 + TypeScript 6                                                        │
│  features/*  ──►  stores (zustand)  ──►  lib/ipc.ts  ──invoke / Channel──┐     │
│  lib/events.ts ◄── événements globaux (tunl://prompt, …) ◄──────────┐    │     │
└─────────────────────────────────────────────────────────────────────│────│─────┘
                                                                      │    │  IPC Tauri 2
┌──────────────────────── Processus Rust (runtime tokio de Tauri) ────│────▼─────┐
│ commands/*  ─► store/ (JSON atomique)      secrets.rs (oo7 → Secret Service)   │
│             ─► sessions.rs (registre des onglets actifs)                       │
│                 ├─ ssh/   (russh) ─► bastion(s) ─► hôte ─► shell PTY           │
│                 ├─ sftp/  (russh-sftp, même pipeline de connexion)             │
│                 └─ rdp/   ─► processus sdl-freerdp (arguments via stdin)       │
│                           └─ si bastion : tunnel local 127.0.0.1:<port>        │
│             ─► wol.rs (UDP)   probe.rs (TCP)   import/ (ssh2-config)           │
│ prompts.rs : demandes à l'utilisateur (clé d'hôte, mot de passe, 2FA) ─────────┘
└────────────────────────────────────────────────────────────────────────────────┘
```

Golden rule: **Rust does everything that touches the network, the disk and the secrets.**
The frontend displays, validates for comfort, and sends intentions.
Rust always re-validates: it's the one that's authoritative.

## 2. Stack and versions

### Frontend (`package.json`)

| Role | Package | Version |
|---|---|---|
| UI | `react`, `react-dom` | ^19.2 (19.3 published) |
| Build | `vite` / `@vitejs/plugin-react` | ^8.3 / ^6.1 |
| Language | `typescript` | ~6.0 (**not** 7 : the ecosystem didn't follow) |
| CSS | `tailwindcss` + `@tailwindcss/vite` | ^4.3 |
| Components | `shadcn` CLI 4.21, style `radix-nova`, `radix-ui` ^1.6, `cn` ^0.4 | — |
| Icons | `lucide-react` | ^1.48 |
| Fonts | `@fontsource-variable/geist`, `@fontsource-variable/geist-mono` | ^5.3 |
| Animations | `motion` (import `motion/react`) + `tw-animate-css` | ^13.4 / ^1.4 |
| State | `zustand` | ^5.0 |
| Forms | `react-hook-form` + `@hookform/resolvers` + `zod` | ^7.89 / ^5.9 / ^4.6 |
| Terminal | `@xterm/xterm` + addons `fit`, `webgl`, `search`, `web-links`, `unicode11` | ^6.0 |
| Palette | `cmdk` (via the shadcn `command` component) | ^1.1 |
| Notifications | `sonner` (via the shadcn `sonner` component) | ^2.0 |
| Long lists | `@tanstack/react-virtual` | ^3.14 |
| i18n | `i18next` + `react-i18next` | ^26 / ^17 |
| Tauri JS | `@tauri-apps/api` ^2.12, plugins `dialog`, `opener`, `window-state`, `clipboard-manager`, `log` | 2.x |
| Quality | `@biomejs/biome` (lint + format) | ^2.5 |
| Tests | `vitest` ^5.0, `jsdom` ^30, `@testing-library/react` ^16.3 | — |

### Backend (`src-tauri/Cargo.toml`), Rust edition **2024**, rustc ≥ 1.90

| Role | Crate | Version |
|---|---|---|
| App | `tauri` / `tauri-build` | 2.12 / 2.7 |
| Plugins | `tauri-plugin-log`, `-dialog`, `-opener`, `-window-state`, `-single-instance`, `-clipboard-manager` | 2.x |
| Async | `tokio` (rt-multi-thread, macros, net, sync, time, io-util, fs), `tokio-util` | 1.53 / 0.7 |
| SSH | `russh` (default features : aws-lc-rs) | 0.63 |
| SFTP | `russh-sftp` | 3.0 |
| Keyring | `oo7` (auto backend : Secret Service outside sandbox, Secret portal in Flatpak) | 0.6 |
| Import ssh_config | `ssh2-config` | 0.8 |
| Serialization | `serde`, `serde_json` | 1.x |
| TS types | `ts-rs` (features `serde-compat`, `uuid-impl`) | 12.0 |
| Errors | `thiserror` | 2.0 |
| Misc | `uuid` (v4, serde), `zeroize` 1.9, `log` 0.4 | — |

⚠ `russh-keys` no longer exists as a separate crate to use: the keys are in `russh::keys`.

### System tools (runtime)

- **FreeRDP 3** : `sdl-freerdp3` / `sdl-freerdp` (preferred), else `xfreerdp3` / `xfreerdp`, else `wlfreerdp3` / `wlfreerdp`.
  Fedora names the binaries without the `3` suffix, Debian and Ubuntu with the suffix.
- Nothing else: no need for the `ssh` binary, all SSH goes through russh.

## 3. Target tree

```
TunL/
├── AGENTS.md                 règles pour l'agent de code
├── docs/                     ces documents
├── tasks/                    fiches de tâches + plan (README.md)
├── index.html
├── package.json  vite.config.ts  tsconfig*.json  biome.json  components.json
├── src/
│   ├── main.tsx  App.tsx  index.css
│   ├── bindings/             ⚙ GÉNÉRÉ par ts-rs — ne jamais éditer
│   ├── components/ui/        ⚙ GÉNÉRÉ par shadcn — retouches minimales et commentées
│   ├── components/           composants partagés (StatusDot, ProtocolBadge, EmptyState…)
│   ├── features/
│   │   ├── shell/            coquille : TopBar, Sidebar, TabBar, StatusBar, AppLayout
│   │   ├── connections/      store, liste, éditeur, import
│   │   ├── sessions/         store des onglets, overlay de connexion
│   │   ├── terminal/         wrapper xterm, thèmes
│   │   ├── sftp/             explorateur, transferts
│   │   ├── rdp/              carte de session RDP
│   │   ├── palette/          palette de commandes, connexion rapide
│   │   ├── prompts/          dialogues clé d'hôte / mot de passe / 2FA
│   │   ├── home/             tableau de bord d'accueil
│   │   └── settings/         onglet Paramètres
│   ├── i18n/                 index.ts, locales/en.json, locales/fr.json
│   ├── lib/
│   │   ├── ipc.ts            SEUL fichier qui appelle invoke()
│   │   ├── ipc-mock.ts       backend simulé pour `npm run dev:web`
│   │   ├── events.ts         SEUL fichier qui appelle listen()
│   │   ├── errors.ts         normalisation AppError → message i18n
│   │   └── utils.ts          cn()
│   ├── dev/Gallery.tsx       galerie du design system (dev uniquement)
│   └── test/setup.ts
└── src-tauri/
    ├── Cargo.toml  build.rs  tauri.conf.json  .cargo/config.toml
    ├── capabilities/default.json
    └── src/
        ├── main.rs  lib.rs               lib.rs = Builder (plugins, état, commandes)
        ├── error.rs                      AppError
        ├── paths.rs                      dossiers config/données/logs
        ├── state.rs                      AppState
        ├── model/  (mod, connection, group, settings, validate)
        ├── store/  (mod, file, migrate)
        ├── secrets.rs
        ├── prompts.rs                    PromptBroker
        ├── sessions.rs                   SessionRegistry
        ├── ssh/    (mod, error, handler, known_hosts, connect, auth, session, shell, chain, forward)
        ├── sftp/   (mod, ops, transfer)
        ├── rdp/    (mod, detect, args, launch)
        ├── wol.rs  probe.rs
        ├── import/ (mod, ssh_config)
        └── commands/ (mod, app, connections, groups, settings, secrets, prompts,
                       ssh, sftp, rdp, wol, probe, import)
```

Size: ≤ 400 lines per file (800 absolute max). If a file grows, we split it **in the task sheet**, not on the spur of the moment.

## 4. IPC contract

### 4.1 Conventions

- Rust command `snake_case` (`connection_create`), always `async`, returns `Result<T, AppError>`.
- JS-side arguments in `camelCase` (automatic conversion from Tauri 2) : `invoke("connection_update", { id, input })`.
- Input and output types : Rust structs `#[derive(Serialize, Deserialize, TS)]` with `#[serde(rename_all = "camelCase")]` and `#[ts(export)]`, generated in `src/bindings/`.
- `AppError` serialized to `{ kind: "<camelCase>", message: string, detail: ErrorDetail | null }`.
  The frontend translates `kind` via `errors.<kind>` and displays `message` as a collapsible detail.
- Identifiers : `Uuid` v4 (string on the TS side).
  **The `sessionId`s are generated by the frontend** (`crypto.randomUUID()`) so the tab exists before the answer.
- Timestamps : `i64` Unix milliseconds (→ `number` in TS thanks to `TS_RS_LARGE_INT=number`).

### 4.2 Data flow

| Need | Mechanism |
|---|---|
| Request / answer | `invoke` (command) |
| Terminal output (bytes) | `Channel<InvokeResponseBody>` Rust → `Channel<ArrayBuffer>` JS, sent as `InvokeResponseBody::Raw(Vec<u8>)` |
| Session events (steps, end, error) | `Channel<SessionEvent>` (JSON), passed at opening |
| Transfer progress | `Channel<TransferEvent>` (JSON) |
| Request to the user (host key, password, 2FA) | global event `tunl://prompt` + command `prompt_answer` |

### 4.3 Command catalogue (v1 target)

| Domain | Commands | Task sheet |
|---|---|---|
| App | `app_info` | T05 |
| Store | `store_load` → `{ groups, connections, quarantined }`, `connection_templates` (default values) | T08 |
| Connections | `connection_create`, `connection_update`, `connection_duplicate`, `connection_delete`, `connection_set_favorite`, `connection_touch` (last connection) | T08 |
| Groups | `group_create`, `group_update`, `group_delete`, `group_reorder` | T08 |
| Settings | `settings_get`, `settings_update` | T08 |
| Secrets | `secret_set`, `secret_has`, `secret_delete` — **no `secret_get`** | T12 |
| Prompts | `prompt_answer` | T17 |
| Host keys | `known_host_remove` | T17 |
| SSH | `ssh_open`, `ssh_write`, `ssh_resize` | T19 |
| Sessions | `session_close` (all types) | T19 |
| SFTP | `sftp_open`, `sftp_list`, `sftp_mkdir`, `sftp_rename`, `sftp_remove`, `sftp_chmod`, `sftp_download`, `sftp_upload`, `transfer_cancel` | T24, T26 |
| RDP | `rdp_detect`, `rdp_open` | T27, T28 |
| WoL | `wol_wake` | T29 |
| Availability | `probe_check` | T30 |
| Import / export | `import_ssh_config_preview`, `import_ssh_config_apply`, `store_export`, `store_import` | T15, T32 |

### 4.4 The IPC mock (`ipc-mock.ts`)

`lib/ipc.ts` checks `isTauri()` (from `@tauri-apps/api/core`). Outside Tauri, in a browser via `npm run dev:web`, it routes to `ipc-mock.ts` : fake data in memory, simulated latencies, errors that can be simulated.

Two uses :
- the agent develops and tests the UI without compiling Rust ;
- the orchestrator takes screenshots of the UI in a headless browser to review it.

**Every task sheet that adds a command also adds it to the mock.**

## 5. The connection pipeline (SSH, SFTP, RDP via bastion)

A single function builds an SSH link, whatever the final use :

```
ssh::connect::establish(ctx, connection_id, reporter) -> Result<SshLink, AppError>

SshLink { target: Handle<ClientHandler>, hops: Vec<Handle<ClientHandler>> }  // hops gardés vivants
```

Steps, each one reported to the frontend via `reporter` (→ `SessionEvent::Step`) :

1. **Wake** (if `wol.wakeBeforeConnect`) : magic packet, then wait for the TCP port (configurable timeout).
2. **Chain** : resolution of the chain `jumpHostId` → ordered list `[bastion1, bastion2, target]`.
   Refused if cycle, if more than 4 hops, or if a link is not SSH.
3. For each link :
   - **Connect** : first link via `TcpStream::connect` (timeout `ssh.connectTimeoutSecs`).
     Subsequent links via `prev.channel_open_direct_tcpip(host, port, "127.0.0.1", 0)` → `channel.into_stream()`,
     then `russh::client::connect_stream(config, stream, handler)`.
   - **HostKey** : `ClientHandler::check_server_key` checks the app's `known_hosts` file, then `~/.ssh/known_hosts`
     read-only. Unknown key : request via `PromptBroker` (blocking, max 5 min).
     Different key : **refusal** with an `ErrorKind::HostKeyChanged` error (no « continuer quand même » option).
   - **Auth** : per `settings.auth.method` (see T18). The secret comes from the keyring or a prompt.
4. **Open** : per the use, shell channel + PTY (T19), `sftp` subsystem (T24) or local tunnel (T23).

Implementation (batch 4) : `ssh::connect::{tcp_connect, handshake}` (T17b), `ssh::auth::authenticate` (T18),
`ssh::session::run_ssh_session` which chains the steps and the shell (T19). Everything receives an `SshContext`
(`known_hosts`, `prompts`, `secrets`, `agent_socket`) rather than the `AppState`, which allows testing the engine
against the T16 containers without Tauri. `ssh::chain` (T22) will insert the hops before the target.

⚠ The connection timeout applies **to TCP only**. It must not include `connect_stream` :
the user may take a minute to read the fingerprint of a host key.
On the russh side, we use `Config { inactivity_timeout, keepalive_interval, keepalive_max }`.

## 6. Sessions (tabs)

```
SessionKind = ssh | sftp | rdp          (+ onglets "internes" côté UI : settings)
États UI    : connecting ─► connected ─► closed
                   └──────► error ──(reconnect)──► connecting
```

- Rust : `SessionRegistry` = `Mutex<HashMap<Uuid, SessionHandle>>` in `AppState`.
  `SessionHandle` contains a `CancellationToken` (tokio-util) and, per the type,
  the emitter of the shell inputs, the SFTP session (`Arc`) or the FreeRDP process.
- Closing a tab → `session_close(id)` → cancellation of the token.
  Each background task does `select!` on the token and cleanly releases its resources.
- Server-side end (shell exit, FreeRDP closed) → `SessionEvent::Closed { reason }` → the tab goes to `closed`
  with a « Reconnecter » button.
- Each session has **its own SSH connection**. No sharing in v1 : it's simpler and more robust.

## 7. Prompts (requests to the user)

`PromptBroker` (Rust) : `HashMap<Uuid, oneshot::Sender<PromptAnswer>>`.

```
backend : broker.ask(PromptRequest) ──emit "tunl://prompt"──► UI : <PromptHost/> affiche le bon dialogue
backend ◄──────────── prompt_answer(id, answer) ◄──────────── UI : l'utilisateur répond
```

Types (detailed in `05-modele-donnees.md`) : `hostKeyUnknown`, `password`, `passphrase`, `keyboardInteractive`.
No answer within 5 minutes, or `session_close` during the wait → `ErrorKind::Cancelled` error.

## 8. RDP

- `rdp/detect.rs` : looks for the client in the order of §2 (or the forced path in settings),
  then checks version 3 via `--version`.
- `rdp/args.rs` : **pure** function `build_args(conn, rdp_settings, target: (host, port), creds) -> Vec<String>`,
  unit-tested.
- `rdp/launch.rs` : launches `<client> /args-from:stdin`, writes the arguments **one per line** on stdin then closes stdin.
  The password therefore never appears in `/proc/<pid>/cmdline` (verified with FreeRDP 3.31).
  stdout and stderr are read line by line, filtered (no secret), and kept in a circular buffer of 200 lines
  for the session card.
- Via bastion : `establish()` up to the bastion, then `ssh::forward` opens `127.0.0.1:<port>` → direct-tcpip to
  `host:3389`, and FreeRDP connects to `/v:127.0.0.1:<port>` with `/server-name:<host>`.
  The port is **unique to the connection** (`tunnel_port`, range 61000–65535, a free port if one is taken) : FreeRDP
  files the accepted certificate under `<serveur>_<port>`, and a new port each session would make each session a
  « première connexion », without verification (T28c).
  The tunnel lives as long as the FreeRDP process lives.

## 9. Persistence

Paths provided by `tauri::Manager::path()` (identifier `io.github.fleorens.TunL`) :

| File | Folder | Content |
|---|---|---|
| `connections.json` | `app_config_dir` | groups + connections (**never any secret**) |
| `settings.json` | `app_config_dir` | settings |
| `known_hosts` | `app_data_dir` | accepted host keys in TunL (OpenSSH format) |
| `*.log` | `app_log_dir` | logs (log plugin, rotation) |

Atomic write : `x.json.tmp` → `fsync` → `rename` → the old version becomes `x.json.bak`.
Unreadable JSON at startup → renamed `x.json.corrupt-<timestamp>`, we start from an empty store,
and the UI shows a persistent warning. Never a silent deletion.

The store lives in memory in `AppState` (`tokio::sync::RwLock<Store>`).
Each valid mutation → builds a **new** `Store` → persists → replaces. No in-place mutation.

## 10. Frontend

- **No router.** One window, tabs. The home screen shows when no tab is active.
- **zustand stores** per domain : `useConnections`, `useSessions`, `useSettings`, `useUi` (sidebar, palette, open editor).
  The store actions call `ipc`. The components read the stores with selectors.
- **Theme** : `dark` class on `<html>` (Tailwind `dark` variant), driven by `useSettings().theme` + `prefers-color-scheme`.
- **i18n** : `t("clé")` everywhere, keys `domaine.sousdomaine.nom`, files `en.json` (reference) and `fr.json`.
- **Shortcuts** : a single module `features/shell/shortcuts.ts` declares the table. The terminal lets these
  combinations pass via `attachCustomKeyEventHandler`.

## 11. Quality and tests

| Level | Tool | What |
|---|---|---|
| Rust unit | `cargo test` | model, validation, store, migrations, RDP args, WoL, ssh_config import, bastion chain |
| Rust integration | `cargo test -- --ignored` with `TUNL_IT=1` | against the OpenSSH containers of `scripts/test-env/` (T16) |
| TS unit | `vitest` | quick connection parser, filters, stores (ipc mocked), utilities |
| Types | `tsc -b` | the whole frontend |
| Style | Biome, `cargo fmt`, `cargo clippy -D warnings` | everything |

`npm run verify` chains everything. **A task sheet is `livrée` only if `npm run verify` passes.**

## 12. Logs

`tauri-plugin-log` (facade `log`) : level `info` in release, `debug` in dev.
Never log : password, passphrase, 2FA answer, clipboard content, terminal bytes, FreeRDP arguments.
Host and user names are allowed.