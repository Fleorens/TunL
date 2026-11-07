# Task tracking: `tasks/` sheets

TunL's "issues" are the **task sheets** `tasks/Txx-*.md`. No GitHub nor GitLab : `origin` is a local bare repository,
`gh` and `glab` are not used.

## Conventions

- A task sheet = a ticket : `tasks/T<NN>[b]-<slug>.md` (slug in French, kebab-case). A new task sheet takes the next
  number ; a task sheet split later takes the `b` suffix (ex. `T17b`).
- Structure : header table (Milestone, Depends on, Read first, Deliverable), then "Why", "Reuse", "Contract",
  "Contract tests", "Steps", "Acceptance criteria". Template : a recent task sheet, for example
  `tasks/T21b-prompts.md`.
- The status lives **only** in `tasks/README.md`, in the "Status" column of the milestone table (see
  `triage-labels.md`). The task sheet itself carries no status.
- The dependencies are in the "Depends on" column ; `node scripts/contract-tests.mjs Txx` refuses a task sheet whose
  dependencies are not `livrée` or `validée`.
- The remarks and history are added at the bottom of the task sheet, under a heading `## Comments`.

## When a skill says "publish to the tracker"

1. Create `tasks/T<NN>-<slug>.md` following the structure above.
2. Add its line in the milestone table of `tasks/README.md` : Sheet, Title, Depends on, Risk, Fallback, Status.

## When a skill says "pick up the ticket"

The user gives the identifier (`T21b`) or the path : `ls tasks/T21b-*.md`. Read the task sheet according to the rules
of `AGENTS.md` (a single read, without the "Contract tests" blocks).

## Wayfinding

Used by `/wayfinder`. An exploration is not a task sheet : it lives in `.scratch/<effort>/`.

- **Map** : `.scratch/<effort>/map.md` (Notes / Decisions-so-far / Fog).
- **Child ticket** : `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, the question in the body. A `Type:`
  line (`research`/`prototype`/`grilling`/`task`), a `Status:` line (`claimed`/`resolved`).
- **Blocker** : a `Blocked by: NN, NN` line at the top. A ticket is unblocked when all the ones it cites are
  `resolved`.
- **Boundary** : the files of `.scratch/<effort>/issues/` that are open, unblocked and not claimed ; the lowest number
  wins.
- **Take** : switch to `Status: claimed` and save before any work.
- **Resolve** : add the answer under `## Answer`, switch to `Status: resolved`, then add a pointer (summary + link) in
  the Decisions-so-far section of `map.md`.
- An exploration that leads to code to write becomes a task sheet `tasks/` (see "publish to the tracker").
