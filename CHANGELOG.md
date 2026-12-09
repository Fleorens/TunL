# Changelog

Every notable change of TunL, newest first. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and the versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.2.0] — 2026-12-09

### Added

- SFTP: select several files (Ctrl, Shift, Ctrl+A) to download or delete them at once; download or upload a whole
  folder as one transfer; transfers wait their turn, three at a time per tab.
- SFTP: edit a remote file in its application; each save is sent back, with a question when the file changed on the
  server meanwhile.
- Open an SFTP tab from a terminal tab, and a terminal in the folder shown.
- Tabs: drag to reorder, duplicate, close the others or those to the right; reopen last time's tabs at startup.
- Terminal: split a tab into up to four panes, side by side or stacked; a right-click menu (copy, paste, saved
  commands).
- Saved commands: sent from the palette or the terminal menu as one paste, never run on their own.
- SSH keys: list and generate ed25519 pairs, install a public key on a server.
- Quick RDP: an `rdp://` address opens an RDP session without saving a connection.
- Closing the window with sessions open asks first.
- A Fedora repository on Copr (`strelok/tunl`).

### Changed

- Quitting closes the SSH sessions, the RDP windows TunL started and the local copies of edited files.

### Fixed

- Sidebar: the list scrolls on its own; a collapsed group stays collapsed after a search.
- Editor: a double click on Save no longer creates two connections.
- Sessions: the error card names the failed step and how to fix it; a port that accepts TCP without speaking SSH no
  longer blocks the tab.
- SFTP: two uploads of the same name no longer corrupt the file; a link to a file downloads like a file; an upload
  no longer brings the explorer back to its start folder; a folder upload keeps every file name.
- Terminal: a very large output no longer freezes the window.
- Saved commands reach the focused pane of a split tab.
- Terminal: in a Wayland session, a typed word was sent twice (`apt update` became `apt apt update`); TunL now runs
  through XWayland when it is there (set `GDK_BACKEND` to choose otherwise).
- SFTP: Edit refuses a file the default application would run instead of opening (`.exe`, `.desktop`, `.jar`,
  binaries…).
- SFTP: when a transfer ends, every free slot of the tab is filled again; the quit dialog counts live.
- Quick connection: the default keys of `~/.ssh` are tried after the agent, before the password.

## [0.1.0] — 2026-10-23 — first preview

### Added

- Connections: create, edit, duplicate, delete; groups, tags, favorites, recents, instant filter.
- SSH sessions in tabs: password, private key and passphrase, SSH agent, keyboard-interactive (two-factor).
- Host keys checked against TunL's own `known_hosts` and `~/.ssh/known_hosts` (read only); a changed key is refused.
- Jump hosts: a chain of up to four saved SSH connections, for SSH, SFTP and RDP.
- SFTP explorer: browse, new folder, rename, delete, permissions, downloads and uploads, drag and drop.
- RDP through FreeRDP 3, credentials on its standard input; through a jump host with a stable tunnel port, so that
  FreeRDP checks the server's certificate.
- Wake-on-LAN, and reachability dots (one TCP connection per address, nothing sent).
- Passwords and passphrases in the system keyring.
- Command palette, quick connect, keyboard shortcuts (F1), arrow keys in lists.
- Import of `~/.ssh/config`; export and import of the connections as a JSON file (without secrets).
- Settings: appearance, terminal, SSH defaults and known hosts, SFTP download folder, RDP client, reachability.
- English and French; light, dark and system themes; reduced motion.
- Packages: `.deb`, `.rpm`, AppImage, with a desktop entry and AppStream metadata.

[Unreleased]: https://github.com/Fleorens/TunL/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/Fleorens/TunL/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Fleorens/TunL/releases/tag/v0.1.0
