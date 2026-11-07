# 00 — Vision and scope

## In one sentence

**TunL** is an SSH, SFTP and RDP connection manager for Linux, beautiful, fast and modern.
It's the tool you open in the morning and keep open all day.

## For whom

The app is public. It targets anyone who regularly connects to remote machines:

- **Sys admin / homelab** : 10 to 200 machines, bastions, machines you wake over the network.
- **Dev** : a few servers, files to push over SFTP, existing `~/.ssh/config` configs.
- **Support / MSP** : Windows machines in RDP, often behind an SSH bastion.

It must appeal to a Termius or Tabby user. It must also reassure a Remmina user:
what's happening is clearly visible, and secrets are left lying around nowhere.

## Product principles (they settle the trade-offs)

1. **Keyboard first.** Everything is done without a mouse: palette `Ctrl+Shift+P`, quick connection, tabs.
2. **No surprises on security.** No plaintext password on disk nor in the process list.
   Host keys are verified, and on any change we block and explain.
3. **Beautiful by default.** A careful dark theme, restrained animations, empty states and errors as much worked on as the rest.
4. **Honest.** Each connection step is visible (wake → bastion → host → authentication → shell).
   Every error says what to do.
5. **Local and private.** No account, no telemetry, no cloud. Data stays in readable files.

## v1 scope (what MUST be delivered)

| Domain | Function |
|---|---|
| Connections | Create / modify / duplicate / delete SSH and RDP connections |
| Organization | Groups (one level, colour), tags, favorites, recent, instant search |
| SSH | Integrated terminal in tabs (xterm.js), password / key / agent / keyboard-interactive auth |
| SSH security | Host key verification (TOFU with confirmation, block if the key changes) |
| Bastion | Jump via another saved SSH connection, chainable (4 hops max) |
| SFTP | Remote file explorer: navigation, create / rename / delete, transfers with progress, drag and drop |
| RDP | Launching FreeRDP 3 in its own window, driven by the app (credentials injected without leak, resolution, clipboard, audio, folder sharing), including via an SSH bastion |
| Wake-on-LAN | « Réveiller » button, automatic wake before connection then waiting for the machine to respond |
| Secrets | Passwords and passphrases in the system keyring (Secret Service: KWallet, GNOME Keyring…) |
| Import | Import of `~/.ssh/config` with preview and selection |
| Comfort | Command palette, quick connection `user@host:port`, status dots for availability, light / dark / system themes |
| Languages | English (default) and French |
| Distribution | `.deb`, `.rpm`, AppImage, Flatpak (Flathub target) |

## Out of v1 scope (deliberately)

- **RDP shown in the app.** It would require integrating FreeRDP in C or IronRDP: it's the riskiest part.
  → v2, see `02-decisions.md` (D04).
- VNC, Telnet, Mosh, serial port.
- Cloud sync, accounts, team sharing.
- Local terminal (shell of the machine), shared screen (split panes).
- Tunnels / port redirections **managed by the user** (the engine exists for RDP via bastion ;
  the dedicated interface will come in v2).
- Windows and macOS. Tauri would allow it later, but we don't care about it in v1.

## Success criteria for v1

- A person who has a `~/.ssh/config` is connected to their first machine in less than 60 seconds after installation.
- Opening an SSH tab to a machine on the LAN takes less than a second, outside authentication.
- The terminal is as smooth as Konsole or GNOME Terminal on `cat` of a large file or `htop`.
- `npm run verify` passes, and the final security review (T40) reports no blocking issue.
