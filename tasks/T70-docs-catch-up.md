# T70 — Public documents catch up with batches 7 to 10

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T69b |
| **Read first** | `CHANGELOG.md` (whole file, 28 lines); `README.md` lines 1 to 30 (§ Features) |
| **Deliverable** | `CHANGELOG.md`, `README.md` (§ Features only), `AGENTS.md` (two sentences); `src/docs-catch-up.test.ts` |

## Why

Found at the global review of 2026-11-09:

- `CHANGELOG.md` has an empty `[Unreleased]` section, while batches 7 to 10 added about twenty functions and fixes
  since `v0.1.0`. The next release would have nothing to say.
- The "Features" list at the top of `README.md` still describes `v0.1.0`: no panes, no saved commands, no SSH keys,
  no folder transfers.
- `AGENTS.md` still says the `docs/` are in French. They were translated (commits of 2026-11-07 and after), so the
  agent is told something false about what it will read.

This sheet changes text only. **No code, no test other than the one below, no other document.**

## Contract

### `CHANGELOG.md`

Replace the empty `## [Unreleased]` section with the text below, as it is. Everything else in the file stays.

```markdown
## [Unreleased]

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
```

### `README.md`, § Features

In the bullet list under `## Features`:

- replace the **SFTP explorer** bullet with:
  `- **SFTP explorer**: browse, create, rename, delete, permissions; downloads and uploads of files and whole folders with progress, several at once, drag and drop from the desktop; edit a remote file in its application, each save sent back.`
- after the **SSH terminal in tabs** bullet, add:
  `- **Panes**: split a terminal tab into up to four panes, side by side or stacked.`
  `- **Saved commands**: send a saved snippet from the palette or the terminal's right-click menu, as one paste that never runs on its own.`
  `- **SSH keys**: list and generate ed25519 pairs, install a public key on a server like ssh-copy-id.`
- in the **Organisation** bullet, add `reorderable tabs reopened at startup` to the list, before `command palette`.

Wrap the lines at 120 columns like the rest of the file. Nothing else changes in `README.md` (the "Where it stands"
table already lists these functions).

### `AGENTS.md`

Two sentences, nothing else:

- in § Language, `Sheets up to T64d and the docs/ are still in French: read them as they are, the code stays in
  English.` becomes `Sheets up to T64d are still in French: read them as they are, the code stays in English.`
  (the `docs/` are in English now);
- the heading `## Map of the documents (in French for now)` becomes `## Map of the documents`.

## Pitfalls

- `CLAUDE.md` is a symbolic link to `AGENTS.md`: edit `AGENTS.md`, never replace the link by a file.
- `src/docs.test.ts` (T39) checks the links and the version of these documents: it must stay green, do not edit it.
- Do not bump the version, do not add a release date, do not touch `## [0.1.0]` nor the two link lines at the end
  of `CHANGELOG.md`.
- Do not translate, reorder or "improve" any other part of the three files.

## Contract tests

### `src/docs-catch-up.test.ts`

```ts
// T70: the changelog and the README's feature list name what batches 7 to 10 added, and AGENTS.md no longer
// says the documents are in French. The files are read through Vite (`?raw`): no Node API here.
import { expect, test } from "vitest";
import agents from "../AGENTS.md?raw";
import changelog from "../CHANGELOG.md?raw";
import readme from "../README.md?raw";

/** A text on one line, single spaces: a wrapped sentence still matches. */
function flat(text: string): string {
  return text.replace(/\s+/g, " ");
}

/** The section of the release that shipped batches 7 to 10 (0.2.0), up to the next version heading. */
function unreleased(): string {
  const start = changelog.indexOf("## [0.2.0]");
  const end = changelog.indexOf("\n## [", start + 1);
  return flat(changelog.slice(start, end === -1 ? undefined : end));
}

test("the changelog says what was added, changed and fixed since 0.1.0", () => {
  const text = unreleased();
  for (const heading of ["### Added", "### Changed", "### Fixed"]) {
    expect(text).toContain(heading);
  }
  for (const topic of [
    "whole folder as one transfer",
    "three at a time per tab",
    "edit a remote file",
    "reopen last time's tabs",
    "up to four panes",
    "Saved commands",
    "install a public key",
    "`rdp://`",
    "Closing the window with sessions open asks first",
    "Copr",
    "no longer creates two connections",
  ]) {
    expect(text).toContain(topic);
  }
});

test("the first release is still there, untouched", () => {
  expect(changelog).toContain("## [0.1.0] — 2026-10-23 — first preview");
  expect(changelog).toContain("[0.1.0]: https://github.com/Fleorens/TunL/releases/tag/v0.1.0");
});

test("the README's feature list names panes, saved commands, SSH keys and folder transfers", () => {
  const features = flat(readme.slice(readme.indexOf("## Features"), readme.indexOf("## Install")));
  for (const topic of [
    "**Panes**",
    "**Saved commands**",
    "**SSH keys**",
    "whole folders",
    "edit a remote file",
    "reopened at startup",
  ]) {
    expect(features).toContain(topic);
  }
});

test("AGENTS.md no longer says the documents are in French", () => {
  const text = flat(agents);
  expect(text).not.toContain("in French for now");
  expect(text).not.toContain("`docs/` are still in French");
  expect(text).toContain("Sheets up to T64d are still in French");
  expect(text).toContain("## Map of the documents ");
});
```

## Steps

1. The test: `node scripts/contract-tests.mjs T70`.
2. `CHANGELOG.md`, then `README.md`, then `AGENTS.md`:
   `npx vitest run src/docs-catch-up.test.ts src/docs.test.ts`.
3. `npm run format`, `npm run review`, checkboxes, status, commit
   `docs: changelog, feature list and agent rules catch up with batches 7 to 10 (T70)`.

## Acceptance criteria

- [x] `npm run review` passes, and `node scripts/contract-tests.mjs T70 --check` prints `OK` everywhere.
- [x] `git diff --stat` shows only `CHANGELOG.md`, `README.md`, `AGENTS.md`, `src/docs-catch-up.test.ts`, this sheet
      and `tasks/README.md`.
- [x] `test -L CLAUDE.md` succeeds (still a symbolic link).

## For Florian to look at

Read the new `[Unreleased]` section of `CHANGELOG.md` and the "Features" list of `README.md` on GitHub: this is the
text of the next release.
