# Security review — TunL v0.1.0

Review carried out on the delivered code, in the repository. Two passes:

- **Pass 1 — code reading (local model)**: this document. Findings noted while reading the code, without fixing.
- **Pass 2 — final review and release checklist** (`tasks/T40-revue-securite-release.md`): the tried and fixed
  findings, the CSP on the binary, the Flatpak, the `v0.1.0` release.

## Pass 1 — code reading (local model)

### 1. Findings table

From most to least severe. A finding is only retained if it has a concrete scenario (who provides the data, the path
in the code, what happens); "could be more robust" does not count.

| # | Severity | Rule | Where | Scenario | Proposed fix |
|---|---|---|---|---|---|
| 1 | minor | S16 | `src-tauri/.cargo/audit.toml:5` | `cargo audit` (650 deps) no longer reports `RUSTSEC-2023-0071` (rsa): the `ignore` line protects an advisory that no longer exists. The comment itself says to remove it as soon as russh depends on a patched version — which seems done. If rsa regresses later, the line would be mute and misleading. | Remove the `RUSTSEC-2023-0071` line and its comment, after confirming that russh uses a patched rsa. |
| 2 | minor | S16 | `src-tauri/.cargo/audit.toml:1` | `cargo audit` reports 6 unignored warnings: 4 "unmaintained" (`proc-macro-error`, `zbus_names`, `zvariant`, `zvariant_derive`), 1 "unsound" (`glib`, RUSTSEC-2024-0429), 1 "yanked" (`yoke-derive`). Transitive deps of `oo7` (keyring backend). None is critical for TunL (TunL does not use `VariantStrIter` from glib). | No action; watch the glib fix. |
| 3 | minor | S7 | `src-tauri/src/sftp/ops.rs:71,73` | `map_sftp_error` builds `{op}: permission denied: {path}` / `{op} failed: {path}`. For `count` and `remove`, `path`/`current` descends into folder names **provided by the server** (ops.rs:152,187). A malicious server returning a folder name containing sensitive data would make it reappear in an error message. This is not a stored secret, so not blocking. | Remove `{path}` from the message, or sanitize it. |

Rules **compliant** (detail per rule below): S1, S2, S3, S4 (code), S5, S6, S8, S9, S10, S11, S12, S13 (code),
S14, S15.

### 2. The S1 to S16 rules

#### S1 — Secrets only in the keyring
`grep -rn "create_item\|to_vec_pretty\|connections" src-tauri/src/secrets.rs src-tauri/src/store/exchange.rs`
- `secrets.rs:172` : `create_item(..., value.expose().as_bytes(), true)` — the secret goes to the Secret Service
  (`oo7`), never in a TunL file.
- `store/exchange.rs:63` `export_file` only clones `groups` + `connections`: no secret field in the JSON export.
- The frontend keeps secrets in `secret-drafts.ts`, outside react-hook-form, never in `localStorage` (only
  `src/lib/theme.ts`, rule `local-storage`).
Verdict: **compliant**.

#### S2 — The frontend never reads a secret
`grep -n "secret_" src-tauri/src/commands/mod.rs` + `npm run rules` (rule `no-secret-read-command`).
- Saved commands: `secret_set`, `secret_has`, `secret_delete` (`commands/mod.rs:165-167`). No `secret_get`.
- The `no-secret-read-command` rule (which looks for `secret_get`/`secretGet` in TS and Rust) is green.
Verdict: **compliant**.

#### S3 — Secrets in memory
`grep -rn "Zeroizing\|SecretValue(\*\*\*)" src-tauri/src`
- `secrets.rs:47` `SecretValue(Zeroizing<String>)` (zeroize on drop), `:61` manual `Debug` that prints `SecretValue(***)`.
- `rdp/args.rs:51` `Debug` of `RdpArgs` writes `/p:***`.
- Tests: `secrets_tests.rs`, `rdp/args_tests.rs:280` `debug_never_shows_the_password`, `prompts_tests.rs:198`
  `assert!(!format!("{secret:?}").contains("hunter2"))`.
Verdict: **compliant**.

#### S4 — No secret in a process argument
`grep -n "\.arg(\|args-from" src-tauri/src/rdp/launch.rs`
- `launch.rs:48` : `command.arg("/args-from:stdin")` alone; the arguments (password included) are written to stdin
  (`launch.rs:60-62`), never in `cmdline`.
Verdict: **compliant in code**. To confirm by hand:
`cat /proc/$(pgrep -f freerdp)/cmdline | tr '\0' ' '` during an RDP session → shows only `/args-from:stdin`.

#### S5 — Nothing injectable in the FreeRDP arguments
`grep -n "no_control\|reserved\|is_control" src-tauri/src/rdp/args.rs src-tauri/src/model/validate_args.rs`
- `args.rs:192` `no_control` rejects `\n`, `\r`, control characters on host/name/serverName/username/domain/password.
- `validate_args.rs:112` `validate_extra_args` rejects the reserved flags (`/p:`, `/u:`, `/v:`, `/args-from`,
  `/server-name`…) and control characters.
Verdict: **compliant**.

#### S6 — Host keys
`grep -n "HostKeyStatus\|Revoked\|Changed" src-tauri/src/ssh/known_hosts.rs` + `commands/prompts.rs`
- `known_hosts.rs:61` `check` : unknown → `Unknown` (refuse by default), different → `Changed` (refuse, no "continue"),
  `@revoked` → `Revoked` (refuse without asking). `known_hosts.rs:119` `learn` writes in `0o600`.
- `commands/prompts.rs:24` `known_host_remove` requires a non-empty host name before deleting.
- `model/connection.rs:141` `RdpCertPolicy { Prompt, Tofu }` : no `Ignore` option.
Verdict: **compliant**. To confirm by hand: key rotation (`scripts/test-env/rotate-host-key.sh`) → refuse;
delete only by typing the host name; RDP via bastion, 2nd session finds its certificate back.

#### S7 — Errors without leakage
`grep -rn "format!\|AppError::new" src-tauri/src/ssh/error.rs src-tauri/src/sftp/ops.rs`
- `error.rs:56` `AppError.message` is technical, in English. `map_russh_error` (`error.rs:38`) rephrases without copying
  what the server sent.
- `ops.rs:66` `map_sftp_error` : op + path, never the server text (see finding 3).
- `secrets.rs:110` `keyring_op` generic; `rdp/commands.rs:74` logs `error.kind`, not the value.
Verdict: **compliant** (minor risk: finding 3).

#### S8 — Logs
`grep -rn "log::" src-tauri/src | grep -iE "secret|password|passphrase|cmdline|args"`
- Only host names, ports, users, steps, error codes are logged.
- `rdp/launch.rs:24` `filter_log_line` drops lines containing `password`, `passwd`, `/p:`, `credential`, `secret`.
Verdict: **compliant**. To confirm by hand: `grep -riE "password|passphrase|BEGIN .*PRIVATE" ~/.local/share/io.github.fleorens.TunL/logs`.

#### S9 — File permissions
`grep -rn "0o700\|0o600\|create_new" src-tauri/src/paths.rs src-tauri/src/store/file.rs src-tauri/src/ssh/known_hosts.rs`
- `paths.rs:44` `ensure_private_dir` forces `0700`; `file.rs:49` `write_json_atomic` creates `.tmp` in `0600` via `create_new`;
  `known_hosts.rs:119` `.bak`/`known_hosts` in `0600`; `exchange.rs:43` export in `0600`.
Verdict: **compliant**. To confirm by hand: `stat -c '%a %n' ~/.config/io.github.fleorens.TunL ~/.config/.../*`.

#### S10 — Terminal
`grep -rn "addon\|WebLinksAddon\|isOpenableUrl\|OUTPUT_CHUNK" src`
- `use-xterm.ts:5-8` : no `addon-clipboard` (OSC 52) — only fit, search, web-links, webgl.
- `use-xterm.ts:79` : a link only opens with `Ctrl+click` and in `http`/`https` (`isOpenableUrl`), via `openExternal`.
- `ssh/shell.rs:17` `OUTPUT_CHUNK = 64 KiB`; `sftp/transfer.rs:21` `CHUNK_SIZE = 64 KiB`: bounded output.
Verdict: **compliant**. To look at on screen: a 200 MB `cat` does not freeze the UI; a link only opens on Ctrl+click.

#### S11 — SFTP
`grep -n "valid_name\|resolves_to_root\|validate_remote_path" src-tauri/src/sftp/ops.rs`
- `ops.rs:17` `validate_remote_path` requires an absolute path without NUL; `:29` `valid_name` rejects `.`/`..`/`/`/NUL on each
  name; `:89,155,187` `list`/`count`/`remove` ignore names that could escape.
- `:166` `remove` refuses the root via `resolves_to_root` (`:217`); `:125` `chmod` bounds the mode to `0o7777`.
Verdict: **compliant**. To confirm by hand: a server with a file name `../x` → ignored.

#### S12 — Import `~/.ssh/config`
`grep -n "Ignored\|ProxyCommand\|LocalCommand\|Match" src-tauri/src/import/ssh_config.rs`
- `ssh_config.rs:261` `make_opt` puts `ProxyCommand`, `LocalCommand`, `RemoteCommand`, `KnownHostsCommand`,
  `LocalForward`… in `Opt::Ignored` and flags them as warnings (`apply_block`), **without ever executing them**.
Verdict: **compliant**. To confirm by hand: `~/.ssh/config` with `ProxyCommand`/`LocalCommand`/`Match exec`/
`KnownHostsCommand` → nothing executed (`strace -f -e execve`).

#### S13 — WebView
`grep -rn "csp\|devCsp" src-tauri/tauri.conf.json` + rule `no-html-injection`
- `tauri.conf.json` : strict CSP in production, `devCsp` disabled in development (the Vite server injects scripts).
- Rule `no-html-injection` (`dangerouslySetInnerHTML`/`eval`/`new Function`) is green.
Verdict: **compliant in code**. To confirm on the release binary (T05/T40): under Xvfb with
`WEBKIT_INSPECTOR_HTTP_SERVER=127.0.0.1:9333`, the meta CSP tag is present, `eval("1")` and the injection of a
`<script>` inline are refused, `fetch("https://example.com")` is refused (`connect-src`).

#### S14 — Minimal Tauri capabilities
`cat src-tauri/capabilities/default.json`
- `opener:allow-open-url` (scoped to `http://` and `https://`), `opener:allow-reveal-item-in-dir`, `clipboard-manager` read
  and write of text, `dialog:allow-open`/`save`, window controls. Nothing else.
Verdict: **compliant**.

#### S15 — Network at the user's initiative
`grep -n "PROBE_TIMEOUT\|MAX_PARALLEL_PROBES\|Skipped\|broadcast" src-tauri/src/probe.rs src-tauri/src/wol.rs src-tauri/src/ssh/forward.rs`
- `probe.rs:19` timeout 2 s, `:21` 16 in parallel, `:84` a host behind a bastion is `Skipped` (no network access).
- `wol.rs:153` `wake_target` excludes a host with a bastion; `forward.rs:20` `bind_local` binds to loopback only.
- No telemetry, no update check.
Verdict: **compliant**. To confirm by hand: `ss -tnp` / `tcpdump -i any not port 22` 10 min, probes off → no
connection; on → one TCP connection per address.

#### S16 — Dependencies
`npm audit --omit=dev` and `cd src-tauri && cargo audit`
- `npm audit` : **0 vulnerabilities**.
- `cargo audit` : exit 0, 6 warnings (finding 2), `RUSTSEC-2023-0071` absent (finding 1). Lockfiles committed, audit in CI
  (T37).
Verdict: **compliant** (findings 1 and 2).

### 3. Threats of `docs/06-securite.md` §1

| Asset | Threat | Protection | Test |
|---|---|---|---|
| Secrets (password, passphrase, 2FA) | leak on disk | `oo7` keyring, never `connections.json`/`settings.json` (S1) | `secrets_tests.rs`, `export_file` without credential |
| | leak in logs | type/step logs only (S8) | `filter_log_line` (`rdp/launch.rs:24`) |
| | leak in `ps`/`/proc/<pid>/cmdline` | FreeRDP via `/args-from:stdin` (S4) | `rdp/args_tests.rs` |
| | leak to the frontend | no `secret_get` (S2) | rule `no-secret-read-command` |
| | leak in an error message | technical `AppError`, rephrased errors (S7) | `error_tests.rs`, `map_sftp_error` |
| Trust in a server (host key) | man in the middle | `check` : unknown→refuse, different→refuse, `@revoked`→refuse (S6) | `known_hosts_tests.rs`, `ssh_hostkey*.rs` |
| User's machine | escape sequences, trap names, huge output | Ctrl+click http(s) links, bounded output, no clipboard addon (S10) | `terminal-keys.test.ts` |
| | trap file names in SFTP | `valid_name`, `resolves_to_root` (S11) | `sftp/ops_tests.rs` |
| Imported config | `ProxyCommand`/`LocalCommand` | ignored and flagged, never executed (S12) | `ssh_config_tests.rs` |
| TunL files | read by another local user | `0700` folders, `0600` files (S9) | `paths tests`, `store ops` |
| Supply chain | compromised dependency | committed lockfiles, `npm`/`cargo audit` in CI (S16) | CI (T37) |

### 4. To do by hand

Checks that need the real app, a real session or privileges, and that I could not run:

- **S1**: after a session with a remembered password, `grep -rIl "<the password>" ~/.config/io.github.fleorens.TunL ~/.local/share/io.github.fleorens.TunL` finds nothing; same in a JSON export.
- **S4**: real RDP session, `cat /proc/$(pgrep -f freerdp)/cmdline | tr '\0' ' '` shows only `/args-from:stdin`.
- **S6**: key changed on the test container (`scripts/test-env/rotate-host-key.sh`) → refuse, delete only by typing the host name; bastion RDP, 2nd session finds its certificate back.
- **S8**: after a day of use, `grep -riE "password|passphrase|BEGIN .*PRIVATE" ~/.local/share/io.github.fleorens.TunL/logs`.
- **S9**: `stat -c '%a %n' ~/.config/io.github.fleorens.TunL ~/.config/io.github.fleorens.TunL/*` → `700`/`600`.
- **S10**: a 200 MB `cat` does not freeze the UI; a link only opens on Ctrl+click in `http(s)`.
- **S11**: a server with a file name `../x` → ignored.
- **S12**: `~/.ssh/config` with `ProxyCommand`/`LocalCommand`/`Match exec`/`KnownHostsCommand` → nothing executed (`strace -f -e execve`).
- **S13**: release binary under Xvfb (`WEBKIT_INSPECTOR_HTTP_SERVER=127.0.0.1:9333`): CSP present, inline `eval`/`<script>`/`fetch` refused.
- **S15**: `ss -tnp` / `tcpdump -i any not port 22` 10 min, probes off → no connection; on → one TCP per address.
- **S16**: re-read `cargo audit` and confirm that russh depends on a patched rsa (remove the ignore line, finding 1).
- **Interface**: does a keyboard-interactive prompt (2FA) hide the answer when the server poses `echo:false`? The data carries the flag (`PromptKind::KeyboardInteractive.prompts[].echo`), the masking depends on the UI — to look at on screen.
- **Flatpak**: a remembered password is not read outside the sandbox (`secret-tool search application io.github.fleorens.TunL`); `flatpak run --command=sh io.github.fleorens.TunL -c 'ls ~'`.

## Pass 2 — final review (Claude, 2026-10-22)

Re-reading of pass 1, looking for the flaws it did not cover, checks on the binary. Each fixed defect is guarded by a test.

### 1. Triage of pass 1 findings

| # | Verdict | Why |
|---|---|---|
| 1 | **false** | `RUSTSEC-2023-0071` does not appear because `src-tauri/.cargo/audit.toml` ignores it. Without this file (`cargo audit -f src-tauri/Cargo.lock` from the root): “1 vulnerability found”, `rsa 0.10.0-rc.18`, no patched version. The exception stays, its justification holds (TunL signs with RSA, never decrypts). |
| 2 | right, attribution corrected | The 6 warnings exist, but `glib` and `proc-macro-error` come from `gtk` (Tauri), `yoke-derive` from `tao`/`tauri`; only `zbus_names`/`zvariant*` come from `oo7`. None is exploitable by TunL. |
| 3 | rejected | A file name from the server, shown to the user in an SFTP error, is not a secret: S7 does not apply. |
| (§4) | compliant | The 2FA answer is hidden when the server poses `echo: false`: `src/features/prompts/PromptInteractive.tsx:66`. |

### 2. Pass 2 findings

| # | Severity | Rule | Where | Scenario | Status |
|---|---|---|---|---|---|
| A | to fix | S5, S12 | `store/exchange.rs`, `plan_import` | A JSON export received from a third party silently brought back the free FreeRDP arguments of an RDP connection (`/drive:`, `/shell:`…) and the home folder share. | fixed `b4f88f7` (removed, the toast says so); `store/exchange_untrusted_tests.rs` |
| B | to fix | S6 | `ssh/forward.rs`, `bind_tunnel` | A tunnel port of the connection already taken → random port → new certificate entry: `/cert:tofu` accepted any certificate. | fixed: on the fallback port, no `/cert:tofu`, FreeRDP asks; `rdp/tunnel_fallback_tests.rs` |
| C | to fix | S6 | `model/validate_args.rs` | An extra `/server-name:` argument (passed last) cancelled the certificate check behind a bastion (T28c). | fixed `bd96796` (reserved); `model/review_lot6_tests.rs` |
| D | minor | — | `plan_import` | A group with an invalid name failed the whole import. | fixed `b4f88f7` |
| E | minor | — | `features/connections/exchange.ts` | The import selector had no JSON filter. | fixed `b4f88f7` |

### 3. Checks done

- **CSP on the binary** (`npx tauri build --debug --no-bundle`, launched under Xvfb with the WebKit inspector): the
  policy arrives in a header (no `meta` tag). Violations caught by `securitypolicyviolation`:
  `script-src-elem inline` (inline script), `script-src-elem https://cdnjs…` (external script), `connect-src
  https://example.com/` (`fetch` refused, `TypeError`), `script-src eval` (`setTimeout` with a string). An `eval`
  launched from the inspector's console passes: it's the inspector that bypasses the CSP, not the page.
- **Context menu**: a `contextmenu` on the page is cancelled; in a text field, it passes (native menu).
- **S4**: `rdp/launch_tests.rs`, `the_arguments_go_on_stdin_and_only_args_from_stdin_on_the_command_line` launches a
  fake FreeRDP and checks that its `argv` equals `/args-from:stdin` alone; `launch()` is the only FreeRDP launch.
- **S12**: `grep -rn "Command::new" src-tauri/src` → only two sites, `rdp/launch.rs:46` (the client) and
  `rdp/detect.rs:133` (its detection). Neither the `~/.ssh/config` import nor the JSON import can launch a program.
- **S16**: `npm audit --omit=dev` → 0; full `npm audit` → `@vitest/mocker` (moderate) and `braces` (high),
  test and build tools only.
- **Flatpak** (manifest): each `finish-args` is commented; no `--filesystem=home`, no
  `--talk-name=org.freedesktop.Flatpak`; `~/.ssh` read-only; FreeRDP compiled in the sandbox.
- **CI**: actions pinned by commit, `permissions: contents: read` except the release job (`contents: write`,
  draft only), no `pull_request_target`, no `${{ github.event… }}` expression in a `run`.

### 4. Threats: addition

| Asset | Threat | Protection | Test |
|---|---|---|---|
| Imported config | JSON export from a third party (RDP options) | options removed on import (finding A) | `store/exchange_untrusted_tests.rs` |
| Trust in an RDP server | unverified certificate behind a bastion | stable port + `/server-name` (T28c), reserved (C), fallback without tofu (B) | `rdp/tunnel_cert_tests.rs`, `model/review_lot6_tests.rs`, `rdp/tunnel_fallback_tests.rs` |

### 5. Accepted risks in writing (Florian, 2026-10-22)

- [x] `RUSTSEC-2023-0071` (`rsa`, Marvin attack): no patched version. TunL never decrypts with RSA, it signs
  once per connection; an ed25519 key or the SSH agent does not go through this crate. Exception kept until a
  patched version.
- [x] `npm audit` advisory on `braces` (via `micromatch` → `fast-glob` → the `shadcn` CLI): denial of service by a
  trap file pattern, in a development tool we launch ourselves; nothing is shipped in the app, and no version of
  `shadcn` fixes it. (`@vitest/mocker`: fixed, Vitest moved to 5.0.5.)
- ~~Rust cache in the release job~~: fixed, the release job no longer uses a cache.
- ~~Probes every 60 s~~: mitigated, Florian's decision. One TCP connection per address **every 5 minutes** by
  default (`model/review_t40_tests.rs`), sending nothing; very strict `sshguard` or `fail2ban` may still count it.
  Adjustable from 15 s to 1 h, or disableable, in Settings.

### 6. Left to do by hand (Florian, on his machine)

Everything is grouped in `scripts/security-checks.sh` (interactive, results in `~/tunl-t40-checks.txt`): S1 (`grep` of the password after a real session and in an export), S8 (logs after use), S9 (`stat` of the
configuration folder), S15 (`ss -tnp` / `tcpdump`, probes off then on), the Flatpak (T40 §3: `secret-tool`,
`ls ~` in the sandbox), then the release checklist (T40 §5: signed tag, packages of the draft).

### 7. Checks done on the devbox (Claude, 2026-10-25)

Development app (`npm run tauri dev`) under Xvfb, against the podman containers of T16, with a test configuration
(test server, bastion, hidden host behind the bastion), then restored. No keyring on the devbox:
registering a secret fails there, which remains to be seen on Florian's machine.

| Rule | Trial | Result |
|---|---|---|
| S15 (probes off) | 5 min without action, `ss` every 0.2 s | OK: no connection to the hosts |
| S15 (probes on, 15 s) | probe state in the interface, `nstat` over 60 s compared to probes off | OK: 7 more connections for 2 addresses (one per address and per round); the host behind the bastion is `skipped`, no packet to it |
| S1 | password session with "remember", JSON export, `grep` of the password | OK: absent from configuration, data, logs, export and the app output |
| S8 | logs after the session | OK: no secret; only “system keyring unavailable”. `Debug` level (russh messages) in development only, `Info` in release (`src-tauri/src/lib.rs:44`) |
| S9 | `stat` | OK: folder 700, `connections.json`, `.bak`, `known_hosts`, `settings.json` and export in 600; logs in 664, in a 700 folder |
| Host key | test server recreated (new key) | OK: connection refused (`hostKeyChanged`) before any authentication |
| Network listening | `ss -tlnp` | OK: the app listens on no port (the one seen during the trial came from the WebKit inspector, enabled for the trial) |

S1 with a real keyring, on Florian's machine (.rpm package v0.1.0, 2026-10-25): password stored in the keyring, `grep` of the password in TunL's configuration and data without result. OK.

Flatpak (T40 §3), on Florian's machine (Fedora, local build of the manifest, 2026-10-25): build and installation
succeeded; icon in the menu; SSH session by password; remembered password absent from
`~/.var/app/io.github.fleorens.TunL`; the sandbox sees of `~` only `.ssh`, `Téléchargements` (Downloads), `.var` and
`.local/share/flatpak` (Flatpak's `--user` installation). RDP not tried (no RDP server at hand). OK.
