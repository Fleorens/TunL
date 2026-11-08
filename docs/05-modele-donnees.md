# 05 — Data model

Source of truth: the Rust types in `src-tauri/src/model/`. The TypeScript types are **generated** from them by ts-rs
(`src/bindings/`). This document fixes their shape. A task sheet that needs a shape change says so explicitly.

## 1. Serde conventions (applied everywhere)

```rust
// Structs
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]

// Enums without data (serialized as strings: "system", "dark"…)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export)]

// Enums with data (discriminated union on the TS side)
#[serde(tag = "<discriminant>", rename_all = "camelCase", rename_all_fields = "camelCase")]
```

- `Uuid` → `string`. `i64` (Unix milliseconds) → `number` (setting `TS_RS_LARGE_INT=number`).
- `Option<T>` → `T | null`. **Always** `null` on the JSON side, never a missing field (no `skip_serializing_if`).
- Default values live in `impl Default` and Rust constructors. The frontend does not invent them:
  it calls the exported constants or uses the backend's response.

## 2. Connections

```rust
pub struct Connection {
    pub id: Uuid,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub group_id: Option<Uuid>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub color: Option<AccentColor>,
    pub notes: Option<String>,
    pub jump_host_id: Option<Uuid>,     // bastion = another SSH connection
    pub wol: Option<WolConfig>,
    pub settings: ProtocolSettings,
    pub created_at: i64,
    pub updated_at: i64,
    pub last_connected_at: Option<i64>,
}

/// Everything the user enters (creation / modification). The backend adds the id and timestamps.
pub struct ConnectionInput {
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: Option<String>,
    pub group_id: Option<Uuid>,
    pub tags: Vec<String>,
    pub favorite: bool,
    pub color: Option<AccentColor>,
    pub notes: Option<String>,
    pub jump_host_id: Option<Uuid>,
    pub wol: Option<WolConfig>,
    pub settings: ProtocolSettings,
}

#[serde(tag = "protocol", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ProtocolSettings {
    Ssh(SshSettings),
    Rdp(RdpSettings),
}

pub struct SshSettings {
    pub auth: SshAuth,
    pub keepalive_secs: Option<u32>,        // None = global setting
    pub connect_timeout_secs: Option<u32>,  // None = global setting
}

#[serde(tag = "method", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum SshAuth {
    Password,              // "password" secret from the keyring, otherwise prompt; keyboard-interactive as fallback
    Key { path: String },  // "passphrase" from the keyring if the key is encrypted, otherwise prompt
    Agent,                 // SSH_AUTH_SOCK
}

pub struct RdpSettings {
    pub domain: Option<String>,
    pub display: RdpDisplay,
    pub multimon: bool,             // default false
    pub dynamic_resolution: bool,   // default true
    pub clipboard: bool,            // default true
    pub audio: RdpAudio,            // default Local
    pub share_home: bool,           // default false
    pub cert_policy: RdpCertPolicy, // default Prompt
    pub extra_args: Vec<String>,    // validated (§6)
}

#[serde(tag = "mode", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum RdpDisplay { Fit, Fullscreen, Fixed { width: u16, height: u16 } }

pub enum RdpAudio { Local, Remote, Off }
pub enum RdpCertPolicy { Prompt, Tofu }

pub struct WolConfig {
    pub mac: String,               // normalized "AA:BB:CC:DD:EE:FF"
    pub broadcast: String,         // IPv4, default "255.255.255.255"
    pub port: u16,                 // default 9
    pub wake_before_connect: bool, // default false
    pub wait_timeout_secs: u32,    // default 120
}

pub enum AccentColor { Slate, Red, Orange, Amber, Green, Teal, Cyan, Blue, Violet, Pink }
```

Example JSON of an SSH connection through a bastion:

```json
{
  "id": "6f1c…", "name": "db-prod", "host": "db.internal", "port": 22, "username": "root",
  "groupId": "a2e0…", "tags": ["prod", "pg"], "favorite": false, "color": null, "notes": null,
  "jumpHostId": "9b7d…", "wol": null,
  "settings": { "protocol": "ssh", "auth": { "method": "key", "path": "~/.ssh/id_ed25519" },
                "keepaliveSecs": null, "connectTimeoutSecs": null },
  "createdAt": 1790000000000, "updatedAt": 1790000000000, "lastConnectedAt": null
}
```

Rendering of `AccentColor`: `src/lib/colors.ts` maps each value to classes from the built-in Tailwind palette
(`bg-red-500 dark:bg-red-400`, etc.). This is the **only** exception to the rule "no color outside tokens".

## 3. Groups

```rust
pub struct Group { pub id: Uuid, pub name: String, pub color: Option<AccentColor> }
pub struct GroupInput { pub name: String, pub color: Option<AccentColor> }
```

The order of groups is the order of the array in the file. `group_reorder(ids)` rewrites it.
Deleting a group **does not delete** its connections: they become "groupless".

## 4. `connections.json` file

```rust
pub struct StoreFile { pub version: u32, pub groups: Vec<Group>, pub connections: Vec<Connection> }
pub const STORE_VERSION: u32 = 1;
```

Migrations: `store/migrate.rs` first reads the JSON into `serde_json::Value`, looks at `version`, applies the steps
`vN → vN+1` up to `STORE_VERSION`, then deserializes. A version **higher** than the known one →
`AppError::new(ErrorKind::Store, "created by a newer TunL")`, without overwriting anything.

What `store_load` returns to the frontend: `StoreSnapshot { groups, connections, quarantined }`, i.e. the same
shape without `version`, plus the list of files quarantined at startup (T08). A `connections.json` written
by a newer version blocks all the store commands, so it is never overwritten.

## 5. Settings (`settings.json`)

```rust
pub struct Settings {
    pub version: u32,                 // 1
    pub language: Language,           // System | En | Fr
    pub theme: ThemeMode,             // System | Dark | Light
    pub reduce_motion: ReduceMotion,  // System | On | Off
    pub terminal: TerminalSettings,
    pub ssh: SshDefaults,
    pub rdp: RdpDefaults,
    pub reachability: ReachabilitySettings,
    pub ui: UiSettings,
}
pub struct TerminalSettings {
    pub theme: TerminalTheme,         // Auto | TunlNight | TunlDay   (Auto = follows the app theme)
    pub font_family: String,          // "Geist Mono Variable"
    pub font_size: u8,                // 13   (8..=32)
    pub line_height: f32,             // 1.25 (1.0..=2.0)
    pub cursor_style: CursorStyle,    // Block | Bar | Underline  (default Bar)
    pub cursor_blink: bool,           // true
    pub scrollback: u32,              // 10_000 (1_000..=100_000)
    pub copy_on_select: bool,         // false
    pub bell: bool,                   // false
}
pub struct SshDefaults { pub connect_timeout_secs: u32 /* 15, 1..=120 */, pub keepalive_secs: u32 /* 30, 0..=3600 */ }
pub struct RdpDefaults { pub client_path: Option<String> }
pub struct ReachabilitySettings { pub enabled: bool /* true */, pub interval_secs: u32 /* 300, 15..=3600 */ }
pub struct UiSettings {
    pub sidebar_width: u16,                     // 272 (220..=400)
    pub sidebar_collapsed: bool,                // false
    pub confirm_close_active_session: bool,     // true
    pub download_dir: Option<String>,           // None = system Downloads folder
}
```

A `settings.json` that is missing, unreadable **or out of bounds** gives the default values (and the same ".corrupt" procedure as the store).
An unknown field is ignored. A missing field takes its default value: `#[serde(default)]` at the level of each settings struct.
struct of settings.

## 6. Validation (Rust `model/validate.rs`, reproduced in zod on the UI side for convenience)

| Field | Rule |
|---|---|
| `name` | after `trim`: 1–80 characters, no control character |
| `host` | after `trim`: 1–253 characters. IPv4, **or** IPv6 without brackets, **or** a host name: tags `[A-Za-z0-9_-]{1,63}` separated by `.`, neither starting nor ending with `-`. No space, `@`, `/` or control character |
| `port` | 1–65535 |
| `username` | optional. After `trim`: 1–128 characters, no control character. Empty string → `None` |
| `tags` | each: `trim` + lowercase, 1–24 characters, `[a-z0-9._-]`. At most 10, deduplicated |
| `notes` | ≤ 2000 characters. Empty → `None` |
| `group_id` | must exist |
| `jump_host_id` | must exist, be SSH and ≠ itself. The full chain does not loop and counts ≤ 4 bastions |
| `SshAuth::Key.path` | 1–4096, absolute or starting with `~/`, no control character |
| `keepalive_secs` / `connect_timeout_secs` | 0–3600 / 1–120 |
| `rdp.domain` | ≤ 64, no control character |
| `RdpDisplay::Fixed` | width 640–8192, height 480–8192 |
| `rdp.extra_args` | ≤ 20 elements. Each: 1–200 characters, starts with `/`, `+` or `-`, **no control character (including `\n` and `\r`)**. Rejection (case-insensitive) of those starting with `/p:`, `/password`, `/u:`, `/d:`, `/v:`, `/port:`, `/args-from`, `/from-stdin`, `/gateway`, `/gp:`, `/gu:`, `/gd:`, `/cert:` |
| `wol.mac` | 6 hex bytes separated by `:` or `-`, or 12 hex digits stuck together. Normalized to `AA:BB:CC:DD:EE:FF` |
| `wol.broadcast` | IPv4 |
| `wol.wait_timeout_secs` | 10–600 |

Why reject `\n`: the FreeRDP arguments are passed **line by line** on stdin. A line break would allow an argument to be injected. The same rule therefore applies to **any** field that ends up in the FreeRDP arguments:
host,
user, domain, password.

A validation error → `AppError::validation("<path>", "<reason>")`, i.e. the message "<path>: <reason>" in English.
The path is that of the field in the JSON, in camelCase (`host`, `settings.auth.path`, `wol.mac`…),
so the UI can attach the error to the right field. The reason never copies the rejected value (S7).
Changing an SSH connection to RDP that serves as a bastion → `ErrorKind::InUse` with `ErrorDetail::InUse { names }`.

Groups: name after `trim` of 1 to 80 characters, no control character, **unique without case sensitivity**.

## 7. Secrets (keyring via oo7)

- Attributes: `{ "application": "io.github.fleorens.TunL", "connection": "<uuid>", "kind": "password" | "passphrase" }`.
- Label shown in KWallet / Seahorse: `TunL — <connection name> (<kind>)`.
- `SecretKind { Password, Passphrase }` (enum without data).
- Deleting a connection deletes its secrets. Duplicating a connection **does not copy** its secrets.

## 8. Message types (IPC)

```rust
// Error returned by all commands (src-tauri/src/error.rs, T05)
pub struct AppError { pub kind: ErrorKind, pub message: String, pub detail: Option<Box<ErrorDetail>> }
// Box: keeps `Result<T, AppError>` small (clippy::result_large_err). TS side: `detail: ErrorDetail | null`
pub enum ErrorKind { NotFound, Validation, Io, Store, Secret, Network, Timeout, Auth,
                     HostKeyRejected, HostKeyChanged, Cancelled, Sftp, RdpClientMissing, Rdp, Wol, InUse, Internal }
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum ErrorDetail {
    HostKeyChanged { host: String, port: u16, key_type: String, fingerprint: String, known_fingerprint: String,
                     known_hosts_path: String, line: u32, removable: bool },   // removable: in TunL's own file (T17)
    InUse { names: Vec<String> },   // e.g. deleting a bastion still in use
}

// Store (T08)
pub enum Protocol { Ssh, Rdp }
pub struct StoreSnapshot { pub groups: Vec<Group>, pub connections: Vec<Connection>, pub quarantined: Vec<String> }
pub struct ConnectionTemplates { pub ssh: ConnectionInput, pub rdp: ConnectionInput, pub wol: WolConfig }

// Prompts
pub struct PromptRequest { pub id: Uuid, pub session_id: Option<Uuid>, pub prompt: PromptKind }
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum PromptKind {
    HostKeyUnknown { host: String, port: u16, key_type: String, fingerprint: String },
    Password { connection_name: String, username: String, host: String, can_save: bool, retry: bool },
    Passphrase { connection_name: String, key_path: String, can_save: bool, retry: bool },
    KeyboardInteractive { connection_name: String, name: String, instructions: String, prompts: Vec<InteractivePrompt> },
}
pub struct InteractivePrompt { pub text: String, pub echo: bool }
#[serde(tag = "kind", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum PromptAnswer { Accept, Reject, Secret { value: SecretValue, save: bool }, Responses { values: Vec<SecretValue> }, Cancel }
// SecretValue: Zeroizing<String> whose Debug prints *** (S3); "string" on the TS side

// Sessions
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum SessionTarget { Saved { connection_id: Uuid }, Quick { host: String, port: u16, username: Option<String> } }  // ssh_open (T19)
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum SessionEvent {
    Step { step: StepKind, label: String, state: StepState },
    Connected,
    Log { line: String },                                   // RDP only, already filtered
    Closed { reason: CloseReason, exit_status: Option<i32> },
    Error { error: AppError },
}
pub enum StepKind { Wake, Hop, Target, HostKey, Auth, Open, Launch }
pub enum StepState { Started, Done, Failed }
pub enum CloseReason { UserClosed, RemoteClosed, ProcessExited, Error }

// Transferts SFTP
#[serde(tag = "type", rename_all = "camelCase", rename_all_fields = "camelCase")]
pub enum TransferEvent {
    Progress { transferred: u64, total: Option<u64>, bytes_per_sec: u64 },
    Done { path: String },   // where the file finished: local (download) or remote (upload) — T26
    Failed { error: AppError },
    Cancelled,
}
pub struct RemoteEntry { pub name: String, pub path: String, pub kind: EntryKind, pub size: u64,
                         pub modified_at: Option<i64>, pub permissions: Option<u32>, pub hidden: bool }
pub enum EntryKind { File, Dir, Symlink, Other }
```

`u64` → number on the TS side. Beyond 2^53 bytes (9 PiB), precision loss is accepted.
