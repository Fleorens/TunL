# 06 — Security

TunL handles passwords, private keys and access to servers. A flaw here costs its users dear. These rules are
**blocking** : a task sheet that violates one is not livrée.

## 1. What we protect, from whom

| Asset | Threat |
|---|---|
| Passwords, passphrases, 2FA responses | leak on disk, in logs, in `ps` / `/proc/<pid>/cmdline`, to the frontend, in an error message |
| Trust in a server (host key) | man-in-the-middle on the network |
| User's machine | malicious server: escape sequences in the terminal, trojaned file names in SFTP, huge output |
| Imported config | `~/.ssh/config` containing `ProxyCommand` / `LocalCommand` (command execution) |
| TunL files | read by another local user |
| Supply chain | compromised dependency |

## 2. Rules

**S1 — Secrets only in the keyring.** Never in `connections.json`, `settings.json`, `localStorage`,
logs, nor a temporary file.

**S2 — The frontend never reads a stored secret.** No `secret_get` command. Rust reads the keyring
itself at connection time. The only path of a secret: input in the UI → Rust → keyring or server.

**S3 — Secrets in memory :** type `zeroize::Zeroizing<String>`, as short a lifetime as possible.
No `Debug` or `Display` that shows them: use a wrapper type whose `Debug` prints `***`.

**S4 — No secret in a process argument.** FreeRDP receives everything via `/args-from:stdin`. This is verifiable :
during an RDP session, `cat /proc/<pid>/cmdline` must show only `/args-from:stdin`.

**S5 — Nothing injectable in the FreeRDP arguments.** Any field that ends up in an argument line (host,
user, domain, password, extra arguments) is refused if it contains `\n`, `\r` or another
control character. The reserved arguments (`/p:`, `/v:`…) are forbidden in the extra arguments.
See `05-modele-donnees.md` §6.

**S6 — Host keys.**
- Unknown key → prompt with the SHA256 fingerprint, **refusal by default** (Cancel, timeout, tab closed).
- Key different from the known one → **refusal**, with no option « continuer quand même ».
  A key of a **different type** than the one registered for the host counts as different; a key marked `@revoked`
  in either of the two `known_hosts` is refused without question.
- Deleting an old key requires a confirmation where you type the host name.
- The RDP certificate policy never offers `ignore`.

**S7 — Errors without leaks.** `AppError.message` is a technical text in English: never a secret, never the content
of a key file. The russh errors are reworded, without copying the received data.

**S8 — Logs.** Allowed: host names, ports, user names, steps, error codes. Forbidden: secrets,
terminal bytes, clipboard content, FreeRDP arguments, file contents.

**S9 — File permissions.** TunL directories in `0700`, files (`connections.json`, `settings.json`,
`known_hosts`, `.bak`, `.tmp`) in `0600`, set at creation.

**S10 — Terminal.**
- No `clipboard` addon for xterm (OSC 52) : a server cannot write to the clipboard.
- Links open only with `Ctrl+click`, only in `http` and `https`, via the `opener` plugin.
- Bounded write batch size, so a huge output does not freeze the UI.

**S11 — SFTP.**
- A remote name containing `/`, `\0`, or equal to `.` or `..`, is ignored with a warning. We never follow it.
- To save locally, we keep only the base name. We never overwrite an existing file:
  suffix ` (1)`, ` (2)`…
- Recursive deletion: confirmation that shows the number of items.

**S12 — Import `~/.ssh/config`.** We **execute nothing**. `ProxyCommand`, `LocalCommand`, `Match exec`,
`KnownHostsCommand` are ignored and reported in the preview. Same principle for the import of a JSON export (T32), which
can come from a third party: the extra FreeRDP arguments and the sharing of the home folder of an RDP connection
are removed, and the toast says so (Florian's decision, reviewed T40).

**S13 — WebView.**
- Strict CSP in production (see §3). No remote content loaded.
- No `dangerouslySetInnerHTML`, no `eval`, no `new Function`.
- WebKit's native context menu disabled, except in input fields.

**S14 — Minimal Tauri capabilities.** We only add a plugin permission to `capabilities/default.json` if a
task sheet requests it, with the narrowest possible scope.

**S15 — Network initiated by the user.** No telemetry, no update check, no network call outside:
- the requested connections;
- Wake-on-LAN;
- availability probes, disableable: TCP connect alone, without data, 2 s timeout, 16 in parallel at most,
  never to a host behind a bastion.

**S16 — Dependencies.** Lockfiles (`package-lock.json`, `Cargo.lock`) committed. `npm audit` and `cargo audit` in CI (T37).
No dependency added outside a task sheet.

## 3. CSP (in `src-tauri/tauri.conf.json` → `app.security.csp`)

```json
{
  "default-src": "'self'",
  "script-src": "'self'",
  "style-src": "'self' 'unsafe-inline'",
  "img-src": "'self' data: blob:",
  "font-src": "'self' data:",
  "connect-src": "ipc: http://ipc.localhost",
  "object-src": "'none'",
  "base-uri": "'none'",
  "form-action": "'none'",
  "frame-ancestors": "'none'"
}
```

`'unsafe-inline'` is authorized **only** for styles: xterm.js, Radix and motion set inline styles.
In development (`devCsp`), no CSP, because the Vite server injects inline scripts. The strict CSP is therefore
**verified on the release binary** (T05, then T40).

## 4. Not applicable to TunL (and why)

Florian's generic checklist mentions points that do not concern a serverless desktop app :

- **SQL injection** : no SQL database (D06).
- **CSRF** : no HTTP server nor cookies. The Tauri IPC is reachable only from the app's WebView, which does
  not load any remote content.
- **Endpoint rate limiting** : no exposed network endpoint. The equivalent is bounding the work we
  set ourselves: probe concurrency (S15), terminal batch size (S10), one prompt at a time per session.

## 5. End-of-task-sheet checklist (the agent works through it)

- [ ] `grep -rniE "password|passphrase|secret" src-tauri/src` : every occurrence that touches logs, `format!`
      or `Debug` is justified.
- [ ] No `println!` / `dbg!` / `console.log` added.
- [ ] Any new Rust command validates its inputs before acting.
- [ ] No new Tauri permission not requested by the task sheet.
- [ ] No new dependency not requested by the task sheet.
