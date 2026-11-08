# 04 — Screens

Tokens and components are described in `03-design.md`. Here, we describe the **layout** and **behavior**
of each screen. The ASCII diagrams give the proportions, not pixel-perfect.
The texts are in French for reading, but **all** go through i18n.

## 1. Main window

Default window 1280 × 800, minimum 960 × 600. Size and position are remembered (plugin `window-state`).

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│ [◧] ◆ TunL        [ ⌕ Search or connect…        Ctrl ⇧ P ]     [+ Nouvelle] [⚙]          │ TopBar 48 px
├──────────────────────┬──────────────────────────────────────────────────────────────┤
│ [⌕ Filter…      ]    │ ● web-01  ✕ │ ◌ db-prod  ✕ │ ● ad-01  ✕ │  +                     │ TabBar 40 px
│                      │ ▔▔▔▔▔▔▔▔▔▔▔ (sliding gradient indicator)                          │
│ FAVORIS              ├──────────────────────────────────────────────────────────────┤
│ ▣ web-01          ●  │                                                              │
│ ▭ ad-01           ●  │                                                              │
│ RECENT               │                    CONTENT AREA                              │
│ ▣ db-prod         ◌  │     (terminal, SFTP, RDP card, settings — or Home)           │
│ GROUPS               │                                                              │
│ ▾ ● Production    4  │                                                              │
│    ▣ db-prod      ◌  │                                                              │
│    ▣ web-01       ●  │                                                              │
│ ▸ ● Homelab       7  │                                                              │
│ NO GROUP             │                                                              │
│    ▣ nas          ○  │                                                              │
│──────────────────────│                                                              │
│ 14 connections  [⇩]   │                                                              │
├──────────────────────┴──────────────────────────────────────────────────────────────┤
│ 3 active sessions                    SSH · deploy@10.0.0.12 · via bastion · 120×40  │ StatusBar 28 px
└─────────────────────────────────────────────────────────────────────────────────────┘
```

Legend: `▣` = SSH icon (mint green), `▭` = RDP (blue), `●` = online, `◌` = connecting (pulses), `○` = offline.

### TopBar (background `sidebar`, bottom border `border`)
- Left: icon button "Show/hide the sidebar" (`PanelLeft`), `Logo` 20 px + wordmark.
- Center: **fake field** (a `button` that looks like an input, max width 460 px, centered). It shows a magnifier,
  the placeholder "Search or connect…" and `ShortcutHint` `Ctrl ⇧ P`. Click → opens the palette.
- Right: `default` button "New" with the `Plus` icon, then icon button `Settings2` (opens the Settings tab).
- The whole bar is non-selectable (`select-none`).

### Sidebar (background `sidebar`, resizable 220–400 px, default 272, collapsible)
- Field "Filter…" (h-8). It filters on name, host, user and tags, without accents or case.
  During a filter, the sections disappear in favor of a flat list of results.
- Sections: **Favorites**, **Recent** (last 5 connections, computed from `lastConnectedAt`), **Groups**
  (collapsible, colored status dot, counter), **No group**. An empty section is hidden, except Groups
  (shows "Create a group").
- Connection line (h-8, `rounded-md`, `px-2`):
  `ProtocolIcon` · name (truncated) · [tag `Waypoints` if bastion] · `StatusDot` on the right.
  - Hover: `bg-sidebar-accent`. The `⋯` button (menu) replaces the status dot.
  - Selected: `bg-sidebar-accent` + a 2 px `bg-primary` bar on the left.
  - Double-click or `Enter`: default action (SSH → terminal, RDP → launch).
  - Right-click or `⋯`: context menu (§8).
- Footer: "N connections", then the Import icon button (`FileInput`).

### TabBar (background `sidebar`)
- Tab: width 120–220 px, `StatusDot` + `ProtocolIcon` + title (connection name, suffixed ` (2)` if it is
  opened several times) + `✕` (visible on hover and on the active tab).
- Active tab: `background` background (it "blends" into the content) + a 2 px `bg-brand-gradient` indicator at the bottom.
- Middle-click = close. Horizontal scroll with a fade on the edges when it overflows.
- `+` button at the end: palette in quick-connect mode.

### StatusBar (background `sidebar`, `text-xs text-muted-foreground`, `font-mono` for the right part)
- Left: "N active sessions" (or nothing if 0).
- Right (depending on the active tab): `ProtocolBadge` · `user@host:port` · "via bastion-01" · size `cols×rows` for
  a terminal · latency if known.

## 2. Home (no active tab)

```
┌──────────────────────────────────────────────────────────────┐
│                                                              │
│   Good evening 👋                         (greeting according to the time)│
│   14 connections · 3 online                                  │
│                                                              │
│   ┌──────────────────────────────────────────────────────┐   │
│   │ ⌕  user@host:port — quick connect            ⏎       │   │  large field (h-12)
│   └──────────────────────────────────────────────────────┘   │
│                                                              │
│   FAVORIS                                                    │
│   ╭──────────────╮ ╭──────────────╮ ╭──────────────╮         │  grid auto-fill minmax(240px,1fr)  
│   │ SSH      ●   │ │ RDP      ○   │ │ SSH      ◌   │         │
│   │ web-01       │ │ ad-01        │ │ db-prod      │         │
│   │ deploy@10.0… │ │ CORP\admin@… │ │ root@db.int… │         │
│   │ ⤷ bastion-01 │ │              │ │ #prod #pg    │         │
│   ╰──────────────╯ ╰──────────────╯ ╰──────────────╯         │
│                                                              │
│   RECENT                                                     │
│   ▣ db-prod        root@db.internal       5 min ago   ⏎      │  list 
│   ▭ ad-01          CORP\admin@10.0.0.5    yesterday           ⏎   │
│                                                              │
│   Ctrl⇧P palette · Ctrl⇧N new connection · F1 shortcuts      │
└──────────────────────────────────────────────────────────────┘
```

- **Connection card** (`ConnectionCard`): `rounded-xl border bg-card p-4`. Hover: §4.4 animation of
  `03-design.md`, and the action buttons appear at the bottom (Connect · SFTP for SSH · Wake if WoL · ⋯).
  Click = connect.
- **First launch** (0 connection): `EmptyState` centered. Title "Welcome to TunL", one line of text,
  three actions: "New connection" (primary), "Import ~/.ssh/config", "Quick connect".

## 3. Connection editor (right side panel, 520 px)

```
┌──────────────────────────────────────────────┐
│ New connection                        ✕      │
│ [  SSH  |  RDP  ]   (segmented control)      │
│ ─────────────────────────────────────────────│
│ General   Authentication   Network   Advanced │  (Tabs)
│                                              │
│ Name *            [web-01                 ]   │
│ Host *           [10.0.0.12        ] Port [22]│
│ User      [deploy                 ]          │
│ Group           [Production          ▾]      │
│ Tags       [prod ✕][web ✕][+      ]          │
│ Color          ● ● ● ● ● ● ● ● ● ●           │
│ Notes            [                       ]   │
│                                              │
│ ─────────────────────────────────────────────│
│                    [Cancel]  [Save]          │  sticky footer
└──────────────────────────────────────────────┘
```

- **General**: name, host, port (pre-filled with 22 or 3389 depending on the protocol; if the user has not changed it,
  it changes with the protocol), user, group (list + "New group…"), tags (entry + `Enter`),
  color (10 dots), notes.
- **Authentication**:
  - SSH: method `Password` / `Private key` / `SSH agent` (radio as cards).
    - Password: optional masked field, written to the keyring on save (empty = asked at the
      connection; the "Remember" checkbox lives in the connection dialog, T18. If a secret already exists:
      "Saved in the keyring ✓" + "Replace" / "Forget" buttons (applied on save). T12.
    - Key: path + "Browse…" button (file dialog, `~/.ssh` folder by default), optional passphrase,
      same logic.
  - RDP: domain, password (same keyring logic).
- **Network**: bastion (list of SSH connections, excluding itself; shows the resulting chain
  "you → bastion-01 → web-01"), Wake-on-LAN (MAC, broadcast address, port, "Wake before connecting",
  wait timeout).
- **Advanced**:
  - SSH: keepalive (s), connection delay (s).
  - RDP: display (Fit / Full screen / Fixed size + width × height), multi-monitor, dynamic resolution,
    clipboard, audio (Local / Remote / None), share my home folder, certificate policy
    (Ask / Trust on first use), extra arguments (validated list).
- Live validation (zod) with a message under the field. `Save` is disabled while the form is
  invalid. `Ctrl+S` saves, `Esc` closes (confirm if changed).
- Title: "New connection" or "Edit web-01". In edit mode, the left footer has "Delete"
  (destructive, with `alert-dialog`).

## 4. Command palette (`Ctrl+Shift+P`)

Floating window centered at 20% from the top, 640 px, `glass rounded-xl shadow-elevated`.

```
┌────────────────────────────────────────────────────────┐
│ ⌕ web                                                  │
│────────────────────────────────────────────────────────│
│ CONNECTIONS                                             │
│ ▣ web-01            deploy@10.0.0.12        ⏎ open     │
│ ▣ web-02            deploy@10.0.0.13                   │
│ QUICK CONNECT                                          │
│ ⚡ SSH to web  (port 22)                                │
│ ACTIONS                                                │
│ + New connection                     Ctrl ⇧ N          │
│ ⇩ Import ~/.ssh/config                                 │
│ ◐ Toggle theme                                         │
│ ⚙ Settings                             Ctrl ,          │
└────────────────────────────────────────────────────────┘
```

- Fuzzy search with `cmdk` on name, host, user and tags.
- If the input looks like `[user@]host[:port]`, a "Quick connect" element appears: SSH by default, RDP if the
  port is 3389 or if the input starts with `rdp://`.
- For a connection, `Enter` = default action, `Ctrl+Enter` = SFTP (if SSH), `Alt+Enter` = edit.

## 5. Terminal tab (SSH)

- The terminal takes over everything, with its own background (theme §9 of `03-design.md`).
- **Mini floating bar** at the top right, visible on hover of the top area or when search is open:
  Search · Open in SFTP · Reconnect · Menu `⋯` (copy `user@host`, font size, close).
- **Search** (`Ctrl+Shift+F`): small floating field with next / previous, case, regex.
- **Connection overlay** (§4.2 of `03-design.md`) over the terminal while `status = connecting`.
- **Error**: centered card, `ShieldAlert` or `Unplug` icon, title, explanation (§7), collapsible "Details",
  buttons "Retry" and "Edit connection".
- **End of session**: banner at the bottom of the terminal (content stays readable): "Session ended (code 0)" +
  Reconnect.

## 6. SFTP tab

```
┌──────────────────────────────────────────────────────────────────────┐
│ [↑] [⟳]  / › var › www › html                 [+ Folder] [⇧ Send] [👁]     │ toolbar       
│──────────────────────────────────────────────────────────────────────│
│ Name ▲                          Size     Modified           Permissions    │
│ 📁 ..                                                                 │
│ 📁 assets                          —      Sep 12, 14:02    drwxr-xr-x  │
│ 📄 index.html                   4.2 KB    yesterday 18:40        -rw-r--r-- │
│ …                                                                     │ virtualized table 
│──────────────────────────────────────────────────────────────────────│
│ ▾ Transfers (2)                                                       │ collapsible panel
│   ⇧ backup.tar.gz → /var/www   ███████░░░ 68 %  12.4 MB/s  [✕]         │
│   ⇩ access.log → ~/Downloads  ✓ done            [📂]                   │
└──────────────────────────────────────────────────────────────────────┘
```

- clickable breadcrumb. Click on the path → edit the path as text (`Enter` to go).
- Sort by column. Folders always first. Hidden files hidden by default (eye button).
- Double-click on a folder: enter. On a file: download to the Downloads folder (adjustable).
- **Drag-and-drop** of files from the desktop → overlay "Drop to send to /var/www/html" → send.
- Context menu: Download…, Rename (inline edit), Delete (confirm, recursive for a folder),
  Copy path, Permissions… (chmod dialog with rwx checkboxes + octal).
- Multiple selection (`Ctrl`, `Shift`) to download or delete.

## 7. RDP tab

RDP display happens in the FreeRDP window. The tab shows a **session card**:

```
            ╭─────────────────────────────────────────╮
            │        ▭  (large icon, gradient halo)     │
            │        ad-01                              │
            │        CORP\admin@10.0.0.5:3389          │
            │        ● Session open · 12 min            │
            │        ⤷ via bastion-01 (127.0.0.1:40123) │
            │                                          │
            │   [Disconnect]   [Relaunch]               │
            │   ▸ FreeRDP log (filtered)                │
            ╰─────────────────────────────────────────╯
```

- States: Launching (overlay "tunnel"), Open, Ended (exit code translated to a phrase when known:
  credentials refused, certificate refused, host unreachable…), Client not found (`EmptyState` with the install commands
  by distribution).

## 8. Context menus (connection)

Connect · Open in SFTP (SSH) · Wake (if WoL) · — · Edit · Duplicate · Add/Remove favorites ·
Move to group ▸ · Copy `user@host` · — · Delete (destructive).

## 9. Prompt dialogs (`features/prompts`)

- **Unknown host key**: `ShieldQuestion` icon, "First connection to db.internal:22", key type,
  fingerprint `SHA256:…` in `font-mono`, selectable, text "Verify this fingerprint with the administrator.",
  buttons "Cancel" / "Trust and continue" (primary).
- **Host key changed** (error, not a prompt): red `ShieldAlert`, old and new fingerprints, explanation
  (§7 of `03-design.md`), buttons "Close" and "Delete the old key…". The latter opens a second confirmation
  where you must type the host name.
- **Password / passphrase**: masked field with eye, "Remember in the keyring", "Cancel" / "Connect".
- **Keyboard-interactive (2FA)**: one question per field, with echo depending on the server (`echo=false` → masked).

## 10. Settings tab

A tab like the others, after the sessions (T31). Vertical navigation on the left (200 px) and content on the right
(max 720 px):
- **Appearance**: theme, language, reduce animations, confirm closing a connected tab.
- **Terminal**: theme, font, size, line spacing, cursor, scrollback, copy on selection. (The bell
  will wait until some code listens to it.)
- **SSH**: connection delay and keepalive by default, known servers (those in TunL's `known_hosts`, with
  "Forget").
- **SFTP**: download folder.
- **RDP**: client detected (path, version) or "not found", program chosen by hand.
- **Availability**: enable probes, interval.
- **About**: version, license, source code, configuration and log folders (show).

Every setting applies **immediately**, without a Save button, with a discreet toast on error.

## 11. Import `~/.ssh/config` (wide dialog)

Table with checkboxes:
`Host` · `HostName` · `User` · `Port` · key · bastion (`ProxyJump` resolved) · warnings (ignored options, e.g.
example `ProxyCommand`.
Generic hosts (`*`) are excluded automatically. Duplicates (same host + port + user as an existing connection
already exists) are unchecked and marked "Already present".
At the bottom: "Import into group [▾]" then "Import N connections".
