# Functions to come — batches 8 and 9 (scoping of 2026-10-27)

Functions retained by Florian after the global review (`docs/09-revue-globale.md`). This document fixes the scope and
the decisions of each. The detailed sheets are written **at the review of the previous batch**: batch 7 modifies SFTP,
the tabs, the terminal and the palette, and a sheet that cites code not yet written would eventually lie.

Deferred for now: port redirections, agent transfer.

## Batch 8 — SFTP and tabs (written at the review of batch 7)

### SFTP: multiple selection (T54)
- Ctrl+click, Shift+click, Ctrl+A in the table; the selection survives sorting, not navigation.
- Download and delete in batch. Deletion counts **all** that goes first (S11), one dialog.
- Rename and Permissions stay actions on a single entry.

### SFTP: recursive folders (T55 download, T56 upload)
- A folder is transferred with its contents; symbolic links are **never** followed (S11), they are
  ignored and counted in a warning.
- A folder transfer is **one** line of the pane: cumulative progress, number of files, one cancellation that
  stops everything and removes the `.part`.
- Name already taken: ` (1)` on the top folder, same as for a file.
- T56: the `sftp_upload` command sends a folder via `upload_dir`; `upload` stays reserved for files and always
  refuses a folder, so the test of T47 stays true (choice made when writing the sheets, 2026-10-30).

### SFTP: edit a remote file (T57 engine, T57b interface)
- « Modify » downloads the file into a private folder (`$XDG_RUNTIME_DIR/tunl/edit/…`, 0700, cleared on closing
  the tab and on startup), then opens it with the default application (plugin `opener`).
- On every local save, the file is sent back, **rewritten in place** (decision D17 of `docs/02`: no `.part`,
  which would lose rights and owner). If the remote file changed in the meantime (size or date), we do not
  overwrite it: we ask.
- Files over 10 MiB: warning before opening.
- To re-read with `docs/06-securite.md`: content never logged, private folder, nothing outside the edit folder.

### SSH ↔ SFTP in one click (T58)
- From an SSH tab: « Open in SFTP » (tab menu, palette) opens an SFTP tab on the same connection.
- From an SFTP tab: « Open a terminal here » opens an SSH tab that does `cd` in the displayed folder (escaped
  path for the shell).
- A new connection every time (no multiplexing on the existing link): simpler, and each tab stays independent.

### Reorderable tabs (T59)
- Drag-and-drop in the tab bar, and Ctrl+Shift+PgUp / PgDn to move the active tab.
- Tab menu: Duplicate (new session on the same target), Close others, Close to the right, Open in SFTP (T58).
  Closing several connected tabs requires **one** confirmation.

### Reopen the tabs from last time (T60)
- On close, TunL keeps the list of tabs (saved connection and type; never a quick connection, never a secret).
- On startup, the home screen proposes « Reopen 3 tabs ». Setting: Never / Ask (default) / Always.
- A connection deleted from here is ignored without error.

### Set aside when writing batch 8

- **SFTP list and symbolic links** (noted at the review of batch 7, assumed, not measured): since T48, `ops::list`
  does a `metadata` per link, one after the other. A folder full of links (`/usr/lib64`) at high latency can take
  several seconds to display. Parallelizing these calls needs `futures-util` (already in `Cargo.lock`) or an
  `Arc<SftpSession>` in `list`: Florian's decision awaited before making it a sheet.

## Batch 9 — SSH, RDP, panes (written at the review of batch 8)

### Saved commands (T61 model and storage, T61b interface)
- Separate file `snippets.json` (0600, atomic write like the store), to not change the version of
  `connections.json`.
- A command: name, text (multi-line), connections or groups where it is proposed (all by default).
- Sent from the palette (« Send: … ») or the terminal menu, with bracketed paste: nothing runs without Enter.
  Management in Settings.
- A command is not a secret: the documentation and the interface say so (do not put a password in it).

### SSH keys (T62 generation, T62b installation on a server)
- Generate an ed25519 key pair in `~/.ssh/` (0600 / 0644), with optional passphrase, without ever overwriting an
  existing file. From Settings → SSH and from the Authentication tab of the editor.
- Install the public key on a server (like `ssh-copy-id`): add to `~/.ssh/authorized_keys` via SFTP, create the
  folder in 0700 and the file in 0600, without duplication. Then offer to switch the connection to « Private key ».

### Quick RDP (T63)
- `rdp://host[:port]` opens an RDP tab directly: direct connection only (no bastion), no stored password (FreeRDP
  asks for it), the default RDP settings of Settings.
- New backend command for a quick RDP target. T63 **takes over the contract** of T51 on `rdp://` (Enter opens the
  tab; « Save as new connection… » stays proposed).

### Terminal in panes (T64 model, T64b render and focus, T64c close and reconnect in the store, T64d on screen)
- An SSH tab can be split into panes (vertical / horizontal, tree of splits); each pane is a full session in its
  own right (its attempt, its flow control of T50).
- Shortcuts: split, close the pane, move to the next pane; resize handles (`react-resizable-panels`, already there).
- The status bar describes the active pane. Closing the last pane closes the tab.

### Decisions taken when writing batch 9 (2026-11-01)

- **Saved commands** : unreadable `snippets.json` → quarantined like `connections.json` (never silently replaced
  by an empty list). Multiple lines only go with bracketed paste; if the shell did not request this mode (`dash`,
  old `bash`), nothing is sent and a toast says so. No final Enter, ever. The terminal gains a right-click menu
  (Copy, Paste, Saved commands).
- **SSH keys** : `rand 0.10` becomes a direct dependency of `tunl`, with only the functionality russh already
  enables (no new crate in `Cargo.lock`). The installation goes through a short SFTP session without a tab (same
  bastions and same questions as a tab), launched from the menu of an SSH connection; the line written is rebuilt
  from the key (`to_openssh`), never copied from the local file, and added at the end of the file.
- **Quick RDP** : target without a saved connection, `RdpSettings::default()`, no password read nor asked by TunL
  (FreeRDP asks for it). The `rdp://` tests of T51 are replaced by those of T63.
- **Panes** : `sessions` stays the list of tabs (T59, T60 unchanged); the panes in addition live in
  `layouts[tabId]`, the first pane is the tab itself. At most 4 panes per tab, not reopened on startup (T60
  reopens only one pane per tab). Each terminal lives in an element created once and moved from one location to
  another: a split never recreates a terminal. Shortcuts: `Ctrl+Shift+D` (to the right), `Ctrl+Shift+S` (at the
  bottom), `Ctrl+Alt+arrows` (next or previous pane), `Ctrl+Shift+W` closes the active pane.
