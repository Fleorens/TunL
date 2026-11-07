# Global review — TunL v0.1.0 (2026-10-27)

Review of the whole application after the release of v0.1.0: interface, ergonomics, code, defects, performance.
Security already covered by `docs/08-revue-securite.md` and the defects frozen at the batch reviews
(`e2e/review-lot*.spec.ts`, `src-tauri/src/model/review_*_tests.rs`) were not re-taken.

## Method

- Green starting point: `npm run verify` (458 Vitest tests, 324 Rust tests, 1 ignored: `keyring_round_trip`).
- Reading of the Rust backend (SSH, bastions, tunnel, SFTP, transfers, RDP, probes, WoL, store, commands) and the front
  (sessions, terminal, sidebar, SFTP, editor, palette, prompts, settings).
- Captures of the mock (Playwright, Chromium): 40 screens in dark and in English (1280 × 800), a selection in light and
  in French, and in 960 × 600. No error nor warning in the console.
- **Observed** : seen on a capture, or reproduced in the mock. **Assumed** : deduced from reading the code, with what
  grounds it; the sheet confirms it with a contract test that fails today. **Reproduced (red test)** : the
  sheet's contract test was run on the code of 2026-10-27 and fails for this reason only. All the batch 7 e2e and Vitest
  tests fail today (except the two non-regression guards); the Rust tests wait for APIs that their sheet creates, except
  `ssh_upload_race.rs`, which compiles and passes clippy on the current code.

## Retained findings

| # | Domain | Finding | Status | Sheet |
|---|---|---|---|---|
| 1 | Sidebar | The list does not scroll by itself: the whole pane scrolls, the filter goes off-screen, the footer stays under the window | observed | T43 |
| 2 | Sidebar | Opening the first tab inserts "Recent" at the top: the list jumps by ~200 px | observed | T43 |
| 3 | Sidebar | A folded group reopens after a search | reproduced (red test) | T43 |
| 4 | Editor | Double-click on "Save" → two identical connections | observed (mock) | T44 |
| 5 | Editor | Initial focus on "SSH" instead of the Name field; large gaps between the fields | observed | T44 |
| 6 | RDP editor | "Multiple screens" active outside fullscreen, without effect | observed | T44 |
| 7 | Sessions | Error card without failed step, without help, without "Close" | observed | T45 |
| 8 | Sessions | Question (password, key) still shown after abandoning the backend (5 min) | assumed | T45 |
| 9 | RDP | End card without "Edit the connection" after an authentication refusal | observed | T45 |
| 10 | SFTP | The end of an upload brings the explorer back to the starting folder | reproduced (red test) | T46 |
| 11 | SFTP | No visual feedback during the counting and the deletion | assumed | T46 |
| 12 | SFTP | Two uploads of the same name at the same time corrupt the file (`.part` truncated) | assumed | T47 |
| 13 | SFTP | A folder dragged fails with an obscure error, after an empty `.part` created | assumed | T47 |
| 14 | SFTP | Counting and deletion: a round-trip network call per entry | assumed | T47 |
| 15 | SFTP | A symbolic link to a file cannot be downloaded | assumed | T48 |
| 16 | SSH | A port that accepts TCP without speaking SSH blocks the tab without end | assumed | T49 |
| 17 | Tunnel | `accept` error → loop at 100% of a core | assumed | T49 |
| 18 | Terminal | No flow control: large display → frozen window, data dropped past 50 MB | assumed, to measure | T50 |
| 19 | Terminal | Copy on selection: one clipboard call per mouse movement | assumed | T50 |
| 20 | Palette | Group titles shown empty | observed | T51 |
| 21 | Palette | `rdp://host` → toast "soon available" in a published version | observed | T51 |
| 22 | Menus | "Remove from favorites ✓" | observed | T51 |
| 23 | French | « Connexion relais », « Hôte sauteur » and « bastion » for the same thing | observed | T51 |
| 24 | Import | Notes and refusals in English in the French interface; file warnings never shown | observed | T52 |
| 25 | Settings | Two close changes: the second clears the first | reproduced (red test) | T53 |
| 26 | Probes | An error toast every round when the probe fails | reproduced (red test) | T53 |
| 27 | Settings | "Title bar" list narrower than the others | observed | T53 |

## Dropped

- **SFTP transfers limited by latency** : false. russh-sftp 3.0.1 already sends several reads and writes
  at once (`max_concurrent_reads`, `max_concurrent_writes`).
- Closing an SFTP tab during a transfer, synchronous `save_store` under lock, double sort of the entries, FreeRDP
  detection redone on every open, RDP connection lost at the bastion not reported: no visible effect at
  TunL's scale, noted here for the record.
- Mouse in X10 mode (bytes > 127) lost: the `ssh_write` IPC takes a string; very rare (the current
  apps use SGR mode).

## Florian's responses (2026-10-27)

1. **Technical error messages in English** : we keep them (no translation of all the messages). The help
   translated by error type of T45 is enough.
2. **Missing functions** : retained and scoped in `docs/10-fonctions-a-venir.md` (lots 8 and 9).
