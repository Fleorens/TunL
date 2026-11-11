# 07 — Development environment

## 1. Prerequisites

| Tool | Version | Check |
|---|---|---|
| Node.js | ≥ 22.12 (Florian's machine: 24.14) | `node --version` |
| Rust | ≥ 1.90 via rustup, `rustfmt` and `clippy` components | `rustc --version && cargo clippy --version` |
| Tauri libraries | WebKitGTK 4.1 + OpenSSL (dev headers) | see below |
| FreeRDP 3 (to test RDP) | ≥ 3.0 | `sdl-freerdp --version` or `sdl-freerdp3 --version` |
| podman (SSH integration tests) | ≥ 5 | `podman --version` |

System packages:

```bash
# Fedora
sudo dnf install webkit2gtk4.1-devel openssl-devel gcc freerdp
# Debian 13 / Ubuntu 24.04+
sudo apt install libwebkit2gtk-4.1-dev libssl-dev build-essential curl wget file libxdo-dev \
                 libayatana-appindicator3-dev librsvg2-dev freerdp3-sdl
# Arch
sudo pacman -S --needed webkit2gtk-4.1 base-devel curl wget file openssl libappindicator-gtk3 librsvg freerdp
```

`rustup component add rustfmt clippy` if `cargo fmt` or `cargo clippy` answers “not installed”.

Florian's machine (Fedora 44, KDE Plasma Wayland), checked on 2026-09-26: everything is already present,
including `rustfmt` and `clippy`. `sudo` asks for a password: **the agent never runs `sudo`**. If a system package
is missing, it stops and reports it.

## 2. npm scripts

| Command | Effect |
|---|---|
| `npm run dev` | Vite server only (port 1420). Opened in a browser, the app runs with **simulated IPC** |
| `npm run tauri dev` | full app (compiles Rust, opens the window) |
| `npm run build` | `tsc -b` then Vite build in `dist/` |
| `npm run tauri build` | release packages (`.deb`, `.rpm`, AppImage). `-- --no-bundle` for the binary alone |
| `npm run typecheck` | `tsc -b` |
| `npm run check` / `npm run format` | Biome: check / fix |
| `npm run test` | Vitest (one pass) |
| `npm run bindings` | regenerates `src/bindings/` from the Rust types (`cargo test export_bindings`) |
| `npm run verify:rust` | `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test` (clippy in `--all-features` from T17b) |
| `npm run test:ssh` | from T17b: `test-env:up`, then the SSH integration tests (`src-tauri/tests/ssh_*.rs`, `test-env` feature) against the containers |
| `npm run rules` | project rules (`scripts/project-rules.mjs`) and the contract tests of every delivered sheet (`contract-tests.mjs --all`) |
| `npm run verify` | typecheck + check + rules + test + verify:rust |
| `npm run e2e` | Playwright scenarios in the system Chromium (`e2e/`), Vite server launched automatically (T05b). A test also fails on a console error (`e2e/support/test.ts`) |
| `TUNL_E2E_PORT=<port> npm run e2e` | runs the suite on its own Vite server (a second clone, or a job), never reusing one |
| `npm run review` | **everything**: `verify`, `test:ssh` (from T17b), then `e2e`. This is the recipe for a sheet |

## 3. Agent work loop

1. `git status` → clean?
2. Read the sheet, code in small steps.
3. After each Rust step: `cd src-tauri && cargo check` (fast). After each TS step: `npm run typecheck`.
4. At the end: `npm run format`, then `npm run review` → everything green.
5. If the sheet touches the UI: `npm run tauri dev` so Florian can look. The agent has no visual access:
   it **says** what to look at.
6. Commit.

## 4. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| White window on launch (especially NVIDIA) | `WEBKIT_DISABLE_DMABUF_RENDERER=1 npm run tauri dev` |
| `error TS5101: Option 'baseUrl' is deprecated` | TypeScript 6: remove `baseUrl`, keep only `paths` |
| TS bindings in `bigint` | `src-tauri/.cargo/config.toml` must set `TS_RS_LARGE_INT = "number"` |
| Generated bindings in `src-tauri/bindings/` | `TS_RS_EXPORT_DIR` missing from `src-tauri/.cargo/config.toml` |
| `shadcn add` asks a question and blocks | launch with `CI=1` and `-y`, and stdin closed: `CI=1 npx shadcn add x -y </dev/null` |
| `npm run e2e`: “Executable doesn't exist” | no system Chromium: `export TUNL_CHROMIUM=/path/to/chromium`, or `npx playwright install chromium` |
| Port 1420 in use | an old `npm run dev` is still running: `pkill -f "vite"` |
| Launched from the VS Code terminal, an Electron app starts as Node | inherited `ELECTRON_RUN_AS_NODE=1` variable. No effect on Tauri, but `env -u ELECTRON_RUN_AS_NODE` if in doubt |

## 5. SSH test environment (from T16)

A podman environment (no root) provides, for T17→T26, a **target** server, a **bastion** and a **hidden host**
(only reachable via the bastion), with all the authentications (password, key, key with passphrase,
keyboard-interactive). `podman` and `ssh-keygen` are enough.

```bash
npm run test-env:up        # builds the image, recreates the 3 containers, writes the state (.state/, ignored)
npm run test-env:check     # checks that everything works (must show « all checks passed »)
npm run test-env:down      # stops the containers and networks (keeps the image and .state/)
```

- Target `127.0.0.1:2222`, bastion `127.0.0.1:2223`; the hidden host publishes none. User `tunl` / `tunl-password`.
- To change a host key to test the refusal (S6): `scripts/test-env/rotate-host-key.sh <target|bastion|hidden>`.
- To wipe everything (containers, networks, image, `.state/`): `npm run test-env:down -- --purge`.
- `scripts/test-env/.state/env.json` (absolute paths, host key fingerprints) is read by the Rust tests of batch 4.

### RDP test servers (by hand, outside `npm run review`)

```bash
npm run test-env:up        # first: RDP reuses the networks and the bastion of the SSH environment
npm run test-env:rdp       # builds the xrdp image (once), recreates the 2 containers
```

- `rdp`: `127.0.0.1:3389` live (`TUNL_RDP_PORT=… npm run test-env:rdp` if the port is taken).
- `rdp-hidden`: host `rdp-hidden`, port 3389, only reachable via the bastion (in TunL: jump host = the bastion
  `127.0.0.1:2223`).
- User `tunl` / `tunl-password`, IceWM desktop with an xterm showing the server name. Self-signed certificate:
  FreeRDP asks to accept it on the first connection.
- `npm run test-env:down` stops them too (`--purge` also removes their image).

## 6. CI and publishing (from T37)

- **`.github/workflows/ci.yml`**, on every push to `main` and every pull request, three jobs:
  `npm run review` (Ubuntu 24.04: Tauri libraries, Playwright's Chromium, the runner's podman);
  the S16 audits (`npm audit --omit=dev --audit-level=high` blocking, full `npm audit` as a warning,
  `cargo audit` in `src-tauri`); `scripts/check-packaging.sh` (desktop entry and metainfo, T36).
- **`.github/workflows/release.yml`**, on a `vX.Y.Z` tag: checks that the tag is the app version
  (`node scripts/check-version.mjs vX.Y.Z`: `package.json`, `tauri.conf.json`, `Cargo.toml`, metainfo, RPM spec),
  builds the `.deb`, the `.rpm` and the AppImage on Ubuntu 22.04, and attaches them with `SHA256SUMS` to a GitHub
  **draft** release. Publishing it is a human decision (list of T40).
- **Copr** (`strelok/tunl`, Fedora 43 and 44, T41): no webhook, the build is launched by hand on every
  version, once the tag is pushed to GitHub. Before the tag, mount `Version:` and add a `%changelog` entry in
  the spec (`check-version.mjs` has checked it since T42). Then, from a machine connected to Copr (`kinit <compte>@FEDORAPROJECT.ORG`):
  `copr-cli buildscm strelok/tunl --clone-url https://github.com/Fleorens/TunL.git --commit vX.Y.Z --method make_srpm`.
  Copr prepares the SRPM (`.copr/Makefile` → `scripts/copr-srpm.sh`, on a machine that may be aarch64: the embedded
  npm cache covers both x64 and arm64), then builds the RPM offline (`packaging/rpm/tunl.spec`), in about
  40 minutes. Logs: `https://download.copr.fedorainfracloud.org/results/strelok/tunl/<chroot>/<build>-tunl/`.
- The actions are **pinned by commit**, their version in a comment. To bump one:
  `git ls-remote https://github.com/<action> 'refs/tags/<tag>^{}'`, then replace the SHA and the comment.
- `cargo audit` reads `src-tauri/.cargo/audit.toml`: each ignored advisory there says why, and it is read again on every
  release (T40). Today: RUSTSEC-2023-0071 (`rsa`, the Marvin attack on decryption; TunL only signs).
- Locally: `cargo install cargo-audit --locked` once, then `cd src-tauri && cargo audit`.
