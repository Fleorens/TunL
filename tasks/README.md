# Implementation plan — TunL v1

77 task sheets in 12 milestones, all written. Each task sheet fits in **one opencode session** of the local model.
The orchestrator (Claude) writes the detailed task sheets **by batch**: each batch is adjusted after rereading what the model
actually delivered. A task sheet that cites code signatures not yet written would end up lying.

## Where we are (2026-11-09)

- Batches 1 to 5: **validated** (T01 → T30). Batch 5 review on 2026-10-20: four defects fixed and frozen
  (`e2e/review-lot5.spec.ts`, `src-tauri/src/sftp/transfer_reserve_tests.rs`), see the review commit.
- Batch 6: **validated** (T28c, T30b, T31 → T39). Review on 2026-10-22: two defects frozen (`e2e/review-lot6.spec.ts`,
  `src-tauri/src/model/review_lot6_tests.rs`). T40 (security review, done by Claude) validated on 2026-10-25: the `v0.1.0` draft packages verified, `.rpm` tested by Florian.
- Batch 7: **validated** (T43 → T53), from the global review of 2026-10-27 (`docs/09-revue-globale.md`). Review on
  2026-10-30: the focus on "Name" of T44 only worked at the app startup (its test passed by luck on
  timing, and the `dev` branch does not run the e2e), fixed and frozen (`e2e/review-lot7.spec.ts`).
- Batch 8: **validated** (T54 → T60, M10: SFTP and tabs). Review on 2026-10-31: T59 relaunched (job #78) then
  completed (title of a duplicate, guard of the close dialog, `tabsRightOf`), visual criteria verified on
  captures of the mock.
- Batch 9: **ready** (T61 → T64d, M10: saved commands, SSH keys, quick RDP, panes), written on 2026-11-01.
  Recommended order: that of the M10 table (each task sheet depends on the previous). Decisions made while
  writing: `docs/10-fonctions-a-venir.md` § "Decisions made while writing batch 9".
- Batch 9: **delivered, not validated yet** (T61 → T64d). The global review of 2026-11-09 found that saved
  commands ignore panes (T66) and that `e2e/review-lot6.spec.ts` had been red on `main` since T62 (fixed at the
  review; the job check did not run the e2e, T65). The screens of batch 9 are still to be looked at on captures.
- Batch 10: **ready** (T65 → T70, M11), written on 2026-11-09 from that review. Recommended order: that of the M11
  table, T65 first (it makes every later job run the e2e).
- Batches 9 and 10: **validated** on 2026-12-09 (`npm run review` green, screens of the mock looked at, review points
  of the batch 10 jobs fixed). Released as v0.2.0 with three fixes outside any sheet: XWayland in a Wayland session
  (a typed word was sent twice), SFTP Edit refuses a file that would run, quick connection tries `~/.ssh` keys.
- From T17b, `npm run review` also starts the SSH test containers (podman, `npm run test:ssh`).
- Awaiting Florian, in the real app (`npm run tauri dev`):
  - T10 and T11: create, modify and delete a connection, with a bastion (see "To look at" of the two task sheets);
  - T05: single instance, window size kept;
  - T12 and T15b: a password in KWallet, the import of your real `~/.ssh/config` ;
  - T21 and T21b: **the first real SSH session** (without bastion until T22), with a server missing from your
    `~/.ssh/known_hosts` to see the host key dialog.
  - T22: a session behind a real bastion (then two);
  - T25 → T26b: an SFTP tab on one of your servers: browse, actions, download (`name (1).ext`, no `.part`
    after cancel), upload via the selector and via drag-and-drop from Dolphin;
  - T28b (FreeRDP 3 installed): a direct RDP session, then via bastion; T29: a real wake; T30: the status dots
    on your network.
  - T28c: an RDP session via bastion, twice in a row: the 2nd does not ask for the certificate again;
  - T30b: F5 in the real app closes the SSH sessions (`ss -tn` on the server side); focus returns to the terminal;
  - T31 → T32: Settings on your real data, an export then an import in an empty profile;
  - T33: the checkmark that gets drawn, and the tunnel in light theme; T34: the focus ring on a tab, the
  tooltips of the SFTP bar;
  - T35: the TunL bar under KDE (move, double-click to maximize, Close reddens on hover);
  - T36 → T38: an `npm run tauri build` (`tunl` package, menu entry, icon), then the Flatpak (`flatpak-builder`).

## How Florian runs a task sheet

Goal set by Florian (2026-09-26): **save the Claude quota as much as possible** and see how far the local model
goes. Claude therefore intervenes only **once per batch**, not once per task sheet.

```bash
cd ~/Documents/GitHub/TunL && opencode      # one fresh session per task sheet
/tache T06                                  # the model codes until `npm run review` is green
```

`/tache` sets the right model and the method that fits in the context of the local model: the task sheet index,
tests written by `scripts/contract-tests.mjs`, targeted reads, resume after compaction. A simple message
("I'll take care of T10") also works, since the rules are in `AGENTS.md`, but without these reminders.

After each task sheet:
1. **Quick check, without Claude**: `npm run review` (1 to 2 minutes). It includes `npm run rules` : project rules,
   and the contract tests of all delivered task sheets still intact. The e2e also fail on a console error,
   and `expectSaneUi` checks the layout without captures (see `AGENTS.md`).
   - Green: take a look at the app (`npm run tauri dev`, "To look at" section of the task sheet), then the next task sheet.
   - Red, or model stuck on a block: new opencode session, then `/repare T06`. The model reruns the acceptance
    and fixes its code without touching the tests.
   - Still red after `/repare` : take the model of the **Fallback** column, or ask Claude "unblock T06".
     “débloque T06”.
2. **At the end of a batch**, a single message to Claude: "review of batch N and write batch N+1". Claude
   rereads the whole batch at once: acceptance, `project-rules: allow` exceptions, the "Where it stands" table of the `README.md`, targeted captures.
   It fixes if needed, turns each defect found into an automatic check, then writes the next task sheets.

Note on the fly what is wrong on screen (text, alignment, color): Claude will handle it at the batch review.

## Statuses

`à écrire` (task sheet not yet detailed) → `prête` → `livrée` (the model is done, `npm run review` green) → `validée`
(reread by Claude at the batch review). What Florian must see in the real app is listed in "Where we are".

## Milestones and task sheets

### M0 — Foundations

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T01 | Initialize the repo (Vite + React + Tauri 2 + Biome + Vitest) | — | medium | Sonnet 5 · medium | validée |
| T02 | Design system: shadcn, TunL tokens, fonts, theme, gallery | T01 | medium | Sonnet 5 · medium | validée |
| T03 | i18n (en / fr): infrastructure, typed keys, parity test | T02 | low | Haiku 4.5 · low | validée |
| T04 | App shell (TopBar, Sidebar, TabBar, StatusBar, empty home), texts via i18n | T03 | medium | Sonnet 5 · medium | validée |
| T05 | Rust base (AppError, paths, state, logs, ts-rs) + `ipc.ts` and mock | T04 | medium | Sonnet 5 · high | validée |
| T05b | Acceptance tests in the browser (Playwright) + `npm run review` | T05 | low | Sonnet 5 · low | validée |

### M1 — Connections

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T06 | Rust data model + validation + bindings + tests | T05b | medium | Sonnet 5 · medium | validée |
| T07 | Atomic JSON store, `.bak`, `.corrupt`, migrations, 0600 permissions | T06 | medium | Sonnet 5 · high | validée |
| T08 | CRUD commands for connections / groups / settings + ipc + mock | T07 | low | Sonnet 5 · low | validée |
| T09 | zustand stores + wired Sidebar (sections, filter, context menu) | T08 | medium | Sonnet 5 · medium | validée |
| T10 | Connection editor — General + Authentication | T09 | medium | Sonnet 5 · medium | validée |
| T11 | Connection editor — Network (bastion, WoL) + Advanced (SSH, RDP) | T10 | medium | Sonnet 5 · medium | validée |
| T12 | Keyring (oo7): `secret_set/has/delete` + secrets in the editor | T11 | medium | Opus 5 · high | validée |
| T13 | Command palette + quick connect + shortcut help (F1) | T15b | medium | Sonnet 5 · medium | validée |
| T14 | Home: favorite / recent cards, first launch | T13 | low | Sonnet 5 · low | validée |
| T15 | Import `~/.ssh/config`: parser, preview, application (backend + mock) | T12 | medium | Sonnet 5 · medium | validée |
| T15b | Import `~/.ssh/config`: dialog (table, selection, group) | T15 | low | Sonnet 5 · medium | validée |

### M2 — SSH

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T16 | Podman test environment (target, bastion, hidden host, test keys) | T05b | medium | Sonnet 5 · medium | validée |
| T17 | Prompts and `known_hosts`: `PromptBroker`, the host key file, SSH errors (Rust) | T12 | medium | Opus 5 · high | validée |
| T17b | SSH handshake: TCP, trust in the host key, tests against podman | T17, T16 | **high** | Opus 5 · high | validée |
| T18 | Authentication: password, key + passphrase, agent, keyboard-interactive | T17b | **high** | Opus 5 · high | validée |
| T19 | Shell session: PTY, byte stream, session registry, `ssh_open` / `write` / `resize` / `close`, mock | T18 | **high** | Opus 5 · high | validée |
| T19b | Host keys: `known_hosts` read like OpenSSH (hashed, wildcards, `@revoked`), changed key type = refused | T19 | medium | Opus 5 · high | validée |
| T20 | xterm.js 6 terminal component (themes, fit, search, links, copy / paste, zoom) | T19 | medium | Sonnet 5 · medium | validée |
| T21 | Session tabs: wired terminal, steps, error, end, reconnect, StatusBar | T20, T19b | medium | Sonnet 5 · medium | validée |
| T21b | Prompts (host key, password, passphrase, 2FA) and changed host key | T21 | medium | Sonnet 5 · medium | validée |

### M3 — Bastion

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T22 | Chain of bastions: resolution, cycles, direct-tcpip + connect_stream, steps | T21b | **high** | Opus 5 · high | validée |
| T23 | Reusable SSH link (`establish`) + local tunnel 127.0.0.1:port → target via the chain (engine for the RDP) | T22, T29 | **high** | Opus 5 · high | validée |

### M4 — SFTP

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T24 | SFTP backend: session, list, mkdir, rename, remove, chmod (+ ipc and mock) | T23 | medium | Sonnet 5 · high | validée |
| T25 | SFTP tab: explorer (breadcrumb, virtualized table, sorting, hidden files) | T24 | medium | Sonnet 5 · medium | validée |
| T25b | SFTP explorer: new folder, rename, delete (with the account), permissions, copy the path | T25 | medium | Sonnet 5 · medium | validée |
| T26 | Transfers: Rust engine (download, upload), cancel, commands, ipc and mock | T25b | **high** | Opus 5 · high | validée |
| T26c | Transfers: model and store (frontend) | T26 | medium | Sonnet 5 · medium | validée |
| T26d | Transfers: panel, download from the explorer (double-click, menu) | T26c | medium | Sonnet 5 · medium | validée |
| T26b | File upload: native selector and drag-and-drop from the desktop | T26d, T28b | medium | Sonnet 5 · medium | validée |

### M5 — RDP

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T27 | FreeRDP detection + pure argument builder + exhaustive tests | T08 | medium | Sonnet 5 · medium | validée |
| T28 | RDP: launch via `/args-from:stdin`, tracking, filtered log, tunnel via bastion (+ ipc and mock) | T23, T27 | **high** | Opus 5 · high | validée |
| T28b | RDP tab: session card, log, translated end, client not found | T28, T26d | medium | Sonnet 5 · medium | validée |
| T28c | RDP via bastion: stable tunnel port and `/server-name`, so FreeRDP verifies the certificate | T28b | medium | Sonnet 5 · medium | validée |

### M6 — Wake-on-LAN and availability

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T29 | WoL: magic packet, button, wake before connect + wait for the port | T22 | low | Sonnet 5 · low | validée |
| T30 | Availability probes (TCP, status dots, latency) | T09 | medium | Sonnet 5 · medium | validée |
| T30b | Fixes to the real app: one probe per address, sessions closed on reload, focus after a dialog, opener 2.7 | T30 | medium | Sonnet 5 · medium | validée |

### M7 — Finishing touches

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T31 | Settings tab: appearance, terminal, availability, about | T30b | medium | Sonnet 5 · medium | validée |
| T31b | Settings: SSH (default values, known servers), SFTP (download folder), RDP (client) | T31 | medium | Sonnet 5 · medium | validée |
| T32 | Export / import JSON of connections (without secrets), "Save" section of Settings | T31b | low | Sonnet 5 · medium | validée |
| T33 | Animations: connection tunnel, checked box drawn, "Reduce animations" also for CSS | T32 | medium | Sonnet 5 · medium | validée |
| T34 | Accessibility and keyboard: `IconButton` everywhere, arrows in the sidebar and the tabs, F1 help | T33 | medium | Sonnet 5 · medium | validée |
| T35 | *(optional)* custom title bar with native fallback | T34 | **high** | Opus 5 · high | validée |

### M8 — Distribution

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T36 | App icon (SVG provided in `branding/`), `tunl` package, `.desktop`, AppStream metainfo, captures | T34 | low | Sonnet 5 · low | validée |
| T37 | deb / rpm / AppImage packages + CI GitHub Actions (acceptance, audits, draft publishing) | T36 | medium | Sonnet 5 · high | validée |
| T38 | Flatpak (manifest, embedded FreeRDP, offline sources) → Flathub | T37 | **high** | Opus 5 · high | validée |
| T39 | Public README, CONTRIBUTING, LICENSE, CHANGELOG | T37 | low | Haiku 4.5 · low | validée |
| T40a | Security review, first pass over the code (findings only, no fix) | T38, T39 | medium | Cyber Tiel | validée |
| T40 | Final security review + publication list (**done by Claude**) | T40a | — | Opus 5 · xhigh | validée |
| T41 | RPM package for COPR (spec, offline sources, build at each tag) | T37, T38 | medium | Cyber Tiel | validée |
| T42 | RPM spec version verified by `check-version.mjs` | T41 | low | Cyber Tiel | validée |

### M9 — Global review (batch 7)

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T43 | Sidebar: the list scrolls on its own, Recent always shown, collapsed groups kept | T34 | low | Sonnet 5 · medium | validée |
| T44 | Editor: a single save, focus on the name, fields tightened, multiple screens fullscreen | T43 | low | Sonnet 5 · medium | validée |
| T45 | Sessions: explicit error card, questions removed at the end of the attempt, "Modify" on the RDP card | T44 | medium | Sonnet 5 · medium | validée |
| T46 | SFTP (interface): an upload no longer returns to the start folder, deletion shows it is working | T45 | low | Sonnet 5 · medium | validée |
| T47 | SFTP (engine): simultaneous uploads without collision, folder refused, counting without a `stat` per entry | T46 | medium | Opus 5 · high | validée |
| T48 | SFTP: a symlink to a file downloads like a file | T47 | medium | Sonnet 5 · high | validée |
| T49 | SSH: delay until the host key, tunnel acceptance loop, one fewer copy | T48 | **high** | Opus 5 · high | validée |
| T50 | Terminal: flow control of large displays, copy on grouped selection | T49 | **high** | Opus 5 · high | validée |
| T51 | Palette and menus: no empty group, quick RDP connect, favorite without checkmark, "bastion" in French | T50 | low | Sonnet 5 · medium | validée |
| T52 | Import `~/.ssh/config`: translated notes and errors, warnings of the file shown | T51 | low | Sonnet 5 · medium | validée |
| T53 | Settings and probes: two close changes kept, a single probe alert | T52 | low | Sonnet 5 · medium | validée |

### M10 — New features (batches 8 and 9)

Scope and decisions: `docs/10-fonctions-a-venir.md`.

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T54 | SFTP: multiple selection, batch download and delete | T53 | medium | Sonnet 5 · medium | validée |
| T55 | SFTP: recursive download of a folder | T54 | medium | Opus 5 · high | validée |
| T56 | SFTP: recursive upload of a folder | T55 | medium | Opus 5 · high | validée |
| T57 | SFTP: edit a remote file — engine (private folder, watch, resend, conflict) | T56 | **high** | Opus 5 · high | validée |
| T57b | SFTP: edit a remote file — interface | T57 | medium | Sonnet 5 · medium | validée |
| T58 | SSH ↔ SFTP in one click (open in SFTP, terminal in the folder) | T57b | low | Sonnet 5 · medium | validée |
| T59 | Tabs: drag to reorder, tab menu (duplicate, close others) | T58 | medium | Sonnet 5 · medium | validée |
| T60 | Reopen the tabs from last time (setting Never / Ask / Always) | T59 | low | Sonnet 5 · medium | validée |
| T61 | Saved commands: model, `snippets.json`, commands, ipc and mock | T60 | medium | Sonnet 5 · high | validée |
| T61b | Saved commands: palette, terminal menu, Settings | T61 | medium | Sonnet 5 · medium | validée |
| T62 | SSH keys: generate an ed25519 pair | T61b | medium | Opus 5 · high | validée |
| T62b | SSH keys: install the public key on a server | T62 | medium | Opus 5 · high | validée |
| T63 | Quick RDP without saving (takes over the contract of T51 on `rdp://`) | T62b | medium | Sonnet 5 · high | validée |
| T64 | Split-terminal: model and store | T63 | medium | Opus 5 · high | validée |
| T64b | Split-terminal: rendering, resizing, focus, shortcuts | T64 | **high** | Opus 5 · high | validée |
| T64c | Split-terminal: close and reconnect a pane (store) | T64b | medium | Opus 5 · high | validée |
| T64d | Split-terminal: close and reconnect on the screen, status bar | T64c | medium | Opus 5 · high | validée |

### M11 — Global review 2 (batch 10)

Findings of the global review of 2026-11-09 (code reading, `npm run verify`, one full e2e run).

| Task sheet | Title | Depends on | Risk | Fallback | Status |
|---|---|---|---|---|---|
| T65 | The job check runs the end-to-end tests, on a port of its own | T64d | low | Sonnet 5 · low | validée |
| T66 | Saved commands follow the focused pane | T65 | low | Sonnet 5 · medium | validée |
| T67 | SFTP folder upload: every file keeps its name, no listing per file | T66 | medium | Opus 5 · high | validée |
| T68 | SFTP transfers: at most three at once per tab, the rest wait | T67 | medium | Sonnet 5 · high | validée |
| T69 | Quitting ends what was running: sessions, FreeRDP, edited files | T68 | **high** | Opus 5 · high | validée |
| T69b | Closing the window with sessions open asks first | T69 | medium | Sonnet 5 · high | validée |
| T70 | Public documents catch up with batches 7 to 10 | T69b | low | Haiku 4.5 · low | validée |

## Critical path

```
T01 → … → T12 ─┬─ T17 → … → T21b → T22 → T29 → T23 ─┬─ T24 → T25 → T25b → T26 → T26b
T05b → T16 ─────┤                                     └─ T28 (with T27) → T28b
                └─ T15 → T15b → T13 → T14        (validated up to T30)
T27, T32 : parallelizable after T08 · T30 : after T09
```

## Batch writing of task sheets

Starting from batch 2, the task sheets are in **contract** format (types, behavior, pitfalls, tests): it is the
local model that writes the code (see `AGENTS.md`).

| Batch | Task sheets | Written when |
|---|---|---|
| 1 | T01 → T05b | **validated** (T05b already in contract format) |
| 2 | T06 → T11 | **validated** at the review of 2026-09-27 (contract format) |
| 3 | T12, T15, T15b, T13, T14, T16 | **validated** at the review of 2026-09-28 |
| 4 | T17 → T21b | **validated** at the review of 2026-10-18 (T19b added on 2026-10-11 after a review of T17 → T19) |
| 5 | T22 → T30 (+ T25b, T26b, T26c, T26d, T28b) | **validated** at the review of 2026-10-20 |
| 6 | T31 → T40 (+ T28c, T30b) | **validated** at the review of 2026-10-22, T40 on 2026-10-25 |
| 7 | T43 → T53 | **validated** at the review of 2026-10-30 (written on 2026-10-27, `docs/09-revue-globale.md`) |
| 8 | T54 → T60 (+ T57b) | **validated** at the review of 2026-10-31 (written on 2026-10-30) |
| 9 | T61 → T64 (+ T61b, T62b, T64b, T64c, T64d) | written on 2026-11-01, at the review of batch 8 |
| 10 | T65 → T70 (+ T69b) | written on 2026-11-09, at the global review (English sheets from here on) |
