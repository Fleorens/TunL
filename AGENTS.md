# TunL — rules for the coding agent

You write the code of **TunL**: an SSH / SFTP / RDP connection manager for Linux, in Tauri 2 + Rust + React.
An orchestrator wrote the architecture (`docs/`) and split the work into task sheets (`tasks/Txx-*.md`).
**You carry out ONE sheet per session, nothing more.**

## Language

- Everything written for an agent is in English: this file and new task sheets. Sheets up to T64d and the
  `docs/` are still in French: read them as they are, the code stays in English.
- Code, identifiers, comments and commits: English.
- Your **final report** is in **French**: Florian reads it.
- Tokens parsed by the scripts keep their spelling: the statuses `livrée` / `validée` in `tasks/README.md`, and
  the sheet headings `## Tests du contrat` / `## Contract tests`, `| **Dépend de** |` / `| **Depends on** |`.

## Mandatory session flow

1. Read the sheet **once, in full**, then, in the documents it cites, **only the sections indicated**.
   Nothing else without a reason. This file (`AGENTS.md`) is already in your instructions: do not reread it.
2. Check the starting point:
   - `git status` must be clean;
   - the sheets listed in "Dépend de" / "Depends on" are `livrée` or `validée`: `node scripts/contract-tests.mjs Txx`
     checks it before writing the tests, and refuses otherwise (exit code 3, "STOP").
   Otherwise, STOP and say so. **No stub to stand in for a sheet not delivered yet**: in T13, a stub written
   "until T15b" broke this rule.
3. Carry out the steps **in order**. Add no feature, dependency, file or refactoring that was not asked for.
4. Write files in reasonable chunks: **never more than about 300 lines per write**.
   Beyond that, create the file then complete it with successive edits.
5. Finish with `npm run format`, then `npm run review` (= `verify` + e2e tests; `npm run verify` alone while
   T05b is not delivered). Everything must be green, and `node scripts/contract-tests.mjs Txx --check` must print
   `OK` for every contract test.
6. In the sheet, tick the acceptance criteria you verified (`- [x]`). In `tasks/README.md`, set the sheet's status
   to `livrée`. If the sheet makes a feature usable, move it into the "Where it stands" table of `README.md`
   ("Works today" column), in one line.
   ⚠ You have **no visual access**. A criterion judged on screen (colour, animation, layout, text shown in the
   window) stays **unticked**, with its wording unchanged. You flag it in your report, and the orchestrator
   checks it with screenshots.
7. Commit: `git add -A && git commit -m "<type>: <summary in English> (Txx)"`,
   with `<type>` ∈ `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`.
8. Answer with a **report, in French**:
   - files created or modified;
   - commands run and their result;
   - deviations from the sheet, and why;
   - what Florian must look at on screen;
   - questions.

## Limited context: read just what you need

Your context is about 130,000 tokens. When it is full, opencode **compacts** it: it replaces it with a summary,
and you lose the detail of everything you read. A session that rereads everything loops (read, compaction,
reread…). In T09, this cost an hour and three compactions without a single line of code written.

- **One single read of the sheet**, at the start, **without the "contract tests" blocks** (the script writes them):
  `awk '/^## (Tests du contrat|Contract tests)/{s=1} /^## (Étapes|Steps)/{s=0} !s' tasks/Txx-*.md`. A test is read
  in its file, and only when it fails. Afterwards, reread only the useful section, by its line numbers:
  `grep -nE '^#{2,4} ' tasks/Txx-*.md` gives the index, then read with offset and limit.
- **Documents**: only the sections cited in "Lire avant" / "Read first" (`grep -nE '^#{1,3} ' docs/xx.md` to find
  them). Never a whole document "just in case".
- **Existing code**: the bare minimum. To know a file's exports: `grep -n "export" <file>`.
  The components of `src/components/ui/` are never read in full.
- **Contract tests**: written by the script (see "Contract sheets"). Do not copy them by hand, do not compare
  them to the sheet yourself.
- **Do not re-check what is settled**: green starting point, identical tests, a dependency's version.
- **Short thinking, no global plan.** One file = one targeted read, one write, then the next, in the order of the
  sheet's steps.
- **Validate in stages.** As soon as the logic is written (types, stores, validation), run `npm run typecheck` and
  the relevant unit tests (`npx vitest run <folder>`), before tackling the UI.
- **After a compaction, do not start over**: `git status --short` shows what is already written, the sheet's index
  tells where to resume. Go straight to the next file.

## Contract sheets (from batch 2 on)

The sheets no longer give the code: they give the **types**, the **expected behaviour**, the **pitfalls**, and
above all the **tests**. You write the whole implementation.
- The test files given in a sheet are **the contract**:
  - you create them with `node scripts/contract-tests.mjs Txx`, never by hand;
  - `node scripts/contract-tests.mjs Txx --check` checks they are identical to the sheet (formatting ignored);
  - you never modify them, never delete them, and never add `.skip`, `.only` or `.todo` to them;
  - a clippy or Biome warning **in a contract test** is not fixed in the test: stop and report it (only the
    formatting by `npm run format` is allowed);
  - you may **add** your own tests next to them.
- Work loop: write → `npm run review` → read the failures → fix the **code** → repeat.
  A sheet is not delivered while a contract test fails.
- A contract test looks wrong to you? Do not touch it: stop and explain why in your report.
- A failing e2e scenario leaves a trace in `test-results/`. Read the error message (it says which element was
  missing or invisible) rather than guessing.

## What `npm run review` checks for you (you have no eyes: these checks stand in for them)

- **`npm run rules`** (in `verify`):
  - `scripts/project-rules.mjs`: the rules that neither TypeScript, nor Biome, nor clippy see. Each one comes from a
    real defect: `as never` / `as any` casts, raw `<input>` instead of the shadcn component, `unwrap()` outside
    tests, `…Request` struct in a Tauri command, command missing from `invoke_handler()`, file over 400 lines,
    **module nearly identical to another** (you rewrote what existed), disabled test, `project-rules: allow`
    exception unknown or covering nothing, rules S1 to S13;
  - `contract-tests.mjs --all`: the contract tests of **every** delivered sheet are intact.
  A rule in red is fixed in the code. If it is really wrong for **one** line, write right above it
  `// project-rules: allow <rule> — <reason>` (in JSX: `{/* … */}`). The orchestrator reviews every exception:
  never use one to silence a real problem.
- **`npm run test:ssh`** (in `review` from T17b on): starts the test SSH servers (podman, T16) then runs the
  integration tests `src-tauri/tests/ssh_*.rs` (Cargo feature `test-env`). Podman missing or a container that does
  not start: stop and give the exact message, do not skip these tests.
- **Every e2e imports `test` and `expect` from `./support/test.ts`**, never from `@playwright/test`: a test then fails
  if the app writes an error or a warning to the console (React warnings included).
- **`expectSaneUi(page)`** (`e2e/support/sanity.ts`): raw i18n key displayed, page wider than the window,
  control without an accessible name, overlapping controls in a dialog, field stuck to a dialog's edge,
  short button stretched across a dialog's whole width.
  In your own e2e scenarios, call it as soon as a new screen or dialog is open.

## Reuse before writing

Every sheet has a **"À réutiliser" / "Reuse"** section: those functions and components exist, use them. Before
creating a helper or a component it does not cite, search whether it exists:
`grep -rn "export function\|export const" src/features src/lib src/components | grep -i <word>`.
Two nearly identical modules make `npm run rules` fail.

## When it gets stuck

- **3 failed attempts on the same error → STOP.** Describe the blocker with the exact error message and what you
  tried.
- **Forbidden** workarounds to "make it pass":
  - `any`, `as unknown as`, `// @ts-ignore`, `// biome-ignore`;
  - `#[allow(...)]`, `unwrap()` or `expect()` to silence an error;
  - deleting or weakening a test;
  - downgrading a version, adding a dependency.
- If the sheet contradicts the existing code or a document: report it. Modify neither the sheet nor the documents
  (except the checkboxes and the status).
- Never `sudo`. If a system package is missing, stop and give Florian the command to run.
- **You stay inside the repository**: no `cd`, no read or write outside it, `/tmp` included. opencode refuses them
  (`Permission denied: external_directory`): do not try to get around that refusal. For a throwaway experiment:
  `node --input-type=module -e '…'` from the root (the project's packages resolve), or a file in the repository,
  deleted before the commit.

## Frozen stack (versions checked on 2026-09-26, details in `docs/01-architecture.md` §2)

Tauri 2.12 · React 19 · TypeScript 6 · Vite 8 · Tailwind CSS 4 · shadcn CLI 4 (style `radix-nova`) · zustand 5 ·
motion 13 · xterm.js 6 · zod 4 · react-hook-form 7 · i18next 26 · Biome 2 · Vitest 5 ·
Rust edition 2024 · tokio · tokio-util 0.7 · russh 0.63 · russh-sftp 3 · oo7 0.6 · ts-rs 12 · thiserror 2 ·
Tauri plugins `opener` and `clipboard-manager` (T20).

## Known pitfalls: your reflexes may come from an older version

| Topic | ✅ Correct here | ❌ Obsolete, do not write |
|---|---|---|
| Tauri JS | `import { invoke, Channel, isTauri } from "@tauri-apps/api/core"` | `@tauri-apps/api/tauri` |
| Tauri permissions | `src-tauri/capabilities/default.json` | `allowlist` in `tauri.conf.json` |
| Tauri Rust | `use tauri::Manager;` + `app.path().app_config_dir()` | `tauri::api::path::*` |
| Tailwind | everything in `src/index.css`: `@import "tailwindcss";`, `@theme`, `@utility` | `tailwind.config.js`, `@tailwind base;` |
| shadcn | `CI=1 npx shadcn add <name> -y </dev/null` (local version, installed in T02) | writing a `ui/` component by hand |
| `cn()` | `import { cn } from "@/lib/utils"` (re-exports the `cn` package) | installing `clsx` or `tailwind-merge` |
| Radix | single package `radix-ui` | `@radix-ui/react-*` |
| React 19 | `ref` is a normal prop | `forwardRef`, `React.FC`, `defaultProps` |
| TypeScript 6 | `@/` alias through `paths` alone | `baseUrl` (error TS5101) |
| Zod 4 | `z.email()`, `z.ipv4()`, `{ error: "..." }` | `z.string().email()`, `{ message: "..." }` |
| motion | `import { motion, AnimatePresence } from "motion/react"` | `framer-motion` |
| xterm.js | `@xterm/xterm`, `@xterm/addon-fit`… | `xterm`, `xterm-addon-fit` |
| russh | `russh::keys::*` (keys, known_hosts, agent) | crate `russh-keys` |
| Lint / format | Biome (`npm run check`) | ESLint, Prettier, oxlint |
| Child of an `asChild` (Radix) | the component accepts `ComponentProps<"button">` and **forwards** the remaining props (`{...props}`): that is how `onContextMenu`, `ref`… get through | a component that keeps only its own props (the menu never opens) |
| Toasts | `toast(t("key"))` or a helper that calls `i18n.t(...)` | `toast("key")` (shows the raw key) |
| Home-made CSS utility (`@utility`) | a dedicated variant (e.g. `bg-brand-soft`) | an opacity modifier (`bg-brand-gradient/10` produces nothing) |
| Radix `Select` | a sentinel value (`"__none__"`) for "none" | `<SelectItem value="">` (crashes on open) |
| zustand selector | select the raw data, derive with `useMemo` (or `useShallow`) | `useStore((s) => s.list.filter(…))` (new array on every render → infinite loop) |
| zod 4 | `{ error: "code" }` in a schema, `ctx.addIssue({ code: "custom", message, path })` in `superRefine` | `{ message: "…" }` in a schema, `z.string().nonempty()` |
| react-hook-form form | render the fields only once the `reset` is done for the open target (or complete `defaultValues`) | fields rendered with `undefined` values, then filled by a `useEffect` ("uncontrolled → controlled" warning) |
| Clickable card containing a radio | `has-checked:` (native input) or `has-[[data-state=checked]]:` (Radix) **on the card** | `peer-checked:` on the parent (only targets the siblings that follow the `peer`) |
| Text in a `<button>` | `text-left` on the label (`flex-1 truncate text-left`) | relying on a parent's `text-left` (the button re-centres) |
| Protocol-specific fields | make them depend on `protocol` (`useWatch`): an SSH connection shows no RDP setting, and vice versa | showing everything in the tab |
| Subcomponent (Biome `noNestedComponentDefinitions` refuses it) | declared at module level (`function Row(props)` outside the parent component), or called as a function (`{cell(x)}`) | `function Row()` written **inside** a component's body then rendered as `<Row />`: new type on every render, React unmounts and remounts it (a field loses focus on every click) |
| Width of a shadcn dialog | override the cap at the same breakpoint: `className="w-[640px] sm:max-w-[640px]"` | `w-[640px]` alone: `DialogContent` keeps `sm:max-w-sm` (384 px) |
| `Button` in a `flex-col` column | `className="self-end"` (or `self-start`) on the button | letting it stretch across the whole width |
| Fully clickable card (stretched link) | the card `relative`, the `<button>` **without** `relative`, `after:absolute after:inset-0`; the actions on top in `z-10`, on one line, and what they cover is hidden on hover | a `<button relative>` (the pseudo-element only covers the button, not the card's padding); actions stacked on a badge |
| `Tooltip` / `Popover` as `asChild` on a checkbox, a switch, a tab | do not combine them: the `aria-label` is enough | `<TooltipTrigger asChild><Checkbox/></TooltipTrigger>`: the tooltip's `data-state` (`closed`) overrides the control's |
| Tauri `Channel` on the JS side | built **only** in `src/lib/ipc.ts`, and only inside Tauri: the mock receives the callback functions | `new Channel()` in a component or a test (its constructor crashes outside Tauri) |
| SSH tests against podman | `src-tauri/tests/ssh_*.rs` with `#![cfg(feature = "test-env")]`, run by `npm run test:ssh` | `#[ignore]`, or a test that "passes" when the containers are missing |
| Arguments of a Tauri command | one Rust parameter per JSON key sent by `ipc.ts` (`id: Uuid, input: ConnectionInput` for `{ id, input }`), and a line in `src-tauri/src/commands/ipc_tests.rs` calling it with those keys | a `req: XRequest` struct (Tauri then expects `{ req: { … } }`: every edit failed in the real app, the mock hid it) |

## Code rules

- **English** for code, identifiers, comments and commits.
- **No hard-coded UI text**: always `t("domain.key")`, with the key added to `src/i18n/locales/en.json`
  **and** `fr.json` (from T03 on).
- Size: files ≤ 400 lines (800 absolute), functions ≤ 50 lines, nesting ≤ 4 levels.
- **Immutability**: never mutate a received object, build a copy (`{ ...obj, field }`, `map`, `filter`).
  On the Rust side, shared state is replaced by a new value, not modified in place.
- **Errors**:
  - Rust: every command returns `Result<T, AppError>`; `unwrap()` and `expect()` only in tests.
  - TS: every `ipc.*` call is inside a `try/catch` that shows a translated toast (`lib/errors.ts`).
- **Boundaries**:
  - `invoke()` appears **only** in `src/lib/ipc.ts`, and `listen()` only in `src/lib/events.ts`;
  - every command added to `ipc.ts` is also added to `ipc-mock.ts`;
  - shared types come from `src/bindings/` (generated): never a type duplicated by hand.
- Generated files, **never edit**: `src/bindings/**`. Components `src/components/ui/**`: generated by shadcn,
  touch-ups only when a sheet asks for them.
- **Styles**: only the token classes (`docs/03-design.md`). No hexadecimal colour nor `oklch()` in a component.
- **Security**: `docs/06-securite.md` is blocking. In particular: no secret in a file, a log, an error message or a
  process argument, and the frontend never reads back a stored secret.
- No `console.log`, `println!` or `dbg!` left in the code. Rust-side logs: `log::info!` / `log::warn!`…

## Useful commands

`npm run dev` (UI only in the browser, simulated IPC) · `npm run tauri dev` (full app) ·
`npm run verify` (types, lint, tests, Rust) · `npm run test:ssh` (SSH against podman) · `npm run e2e` (Playwright
scenarios) · `npm run review` (all three) · `npm run bindings` (TS types from Rust) · `cd src-tauri && cargo check` (fast) ·
`node scripts/contract-tests.mjs Txx` (writes the contract tests) · `node scripts/contract-tests.mjs Txx --check`
(checks they have not moved).

## Map of the documents (in French for now)

| Document | When to read it |
|---|---|
| `docs/00-vision.md` | to understand the product |
| `docs/01-architecture.md` | any Rust or IPC sheet |
| `docs/02-decisions.md` | before wanting to "do it differently" |
| `docs/03-design.md` | any UI sheet |
| `docs/04-ecrans.md` | the section of the screen involved |
| `docs/05-modele-donnees.md` | any sheet touching the types |
| `docs/06-securite.md` | any sheet touching secrets, the network, files, processes |
| `docs/07-dev.md` | install, scripts, troubleshooting |
| `tasks/README.md` | plan, dependencies, statuses |

## Agent skills

### Issue tracker

The tickets are the sheets `tasks/Txx-*.md`, status in `tasks/README.md`. See `docs/agents/issue-tracker.md`.

### Triage labels

Only `needs-triage` (`à écrire`) and `ready-for-agent` (`prête`) are mapped; the other roles are not used. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `CONTEXT.md` (created when needed) + decisions in `docs/02-decisions.md`. See `docs/agents/domain.md`.
