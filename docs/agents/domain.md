# Domain documentation

How the engineering skills read TunL's documentation before exploring the code. Single-context repository.

## Before exploring, read

- **`CONTEXT.md`** at the root, if it exists (the domain glossary).
- **`docs/02-decisions.md`** : the architecture decisions (D01, D02…). They serve as ADRs. Read those that touch the
  work zone.
- The **section** useful of the document in question (`docs/01-architecture.md`, `docs/05-modele-donnees.md`,
  `docs/06-securite.md`…), according to the map of documents in `AGENTS.md`. Never a whole document.

If `CONTEXT.md` does not exist, **continue without reporting it** ; do not suggest creating it in advance. The skill
`/domain-modeling` creates it when a term is actually decided.

## Structure

```
/
├── CONTEXT.md              ← glossary (created as needed)
├── docs/
│   ├── 02-decisions.md     ← decisions D01…Dnn (no docs/adr/)
│   └── 0x-*.md
└── src/, src-tauri/
```

A new decision is added to `docs/02-decisions.md` under a heading `## Dnn — <title>`, with the next number.
Do not create a `docs/adr/` folder.

## Use the glossary's terms

When an output names a domain concept (task sheet title, refactor proposal, hypothesis, test name), use the term
defined in `CONTEXT.md`, without drifting to a synonym it rules out.

If the concept is missing from the glossary: either invent a language the project does not use (to reconsider), or
there is a real gap (to note for `/domain-modeling`).

## Report conflicts with a decision

If an output contradicts a decision from `docs/02-decisions.md`, say so explicitly rather than overriding it:

> _Contradicts D06 (JSON files rather than SQLite), but to reopen because…_
