# T65 — The job check runs the end-to-end tests, on a port of its own

| | |
|---|---|
| **Milestone** | M11 — Global review 2 (batch 10) |
| **Depends on** | T64d |
| **Read first** | `docs/07-dev.md` § scripts (find it with `grep -nE '^#{1,3} ' docs/07-dev.md`) |
| **Deliverable** | `.devbox/check`, `playwright.config.ts`, one sentence in `docs/07-dev.md`; `src/job-check.test.ts` |

## Why

A job's work is merged when `.devbox/check` passes, and that script only runs `npm run verify`: the end-to-end
tests are not in it. Observed at the global review of 2026-11-09: `e2e/review-lot6.spec.ts` had been failing on
`main` since T62 (the SSH keys list pushed the known-hosts list below the fold of a 900 × 700 window) and nobody
saw it. The same happened at the batch 7 review. The test itself is fixed; this sheet closes the hole.

The check cannot simply call `npm run e2e`: `playwright.config.ts` reuses any server already listening on port 1420
(`reuseExistingServer: true`), and on the devbox that may be the Vite server of **another clone**. The suite would
then test someone else's code.

## Reuse (do not rewrite)

- `playwright.config.ts` as it is: only its port and its `webServer` block change.
- `.devbox/check` as it is: the dependency install and `npm run verify` stay, in that order.

## Contract

### `playwright.config.ts`

When the environment variable `TUNL_E2E_PORT` is set, the suite starts its **own** Vite server on that port and
never reuses one. Without it, nothing changes (port 1420, `npm run dev`, a running server is reused).

```ts
// TUNL_E2E_PORT: run the suite on its own Vite server, on that port, never reusing one (the job check, or a
// clone beside a running `npm run dev`).
const ownPort = process.env.TUNL_E2E_PORT;
const baseURL = `http://localhost:${ownPort ?? "1420"}`;

// …in defineConfig: `use.baseURL` is `baseURL`, and:
webServer: ownPort
  ? {
      command: `npx vite --port ${ownPort} --strictPort`,
      url: baseURL,
      reuseExistingServer: false,
      timeout: 60_000,
    }
  : {
      command: "npm run dev",
      url: baseURL,
      reuseExistingServer: true,
      timeout: 60_000,
    },
```

### `.devbox/check`

After `npm run verify`, the script runs the end-to-end suite on port 1521:

```bash
TUNL_E2E_PORT=1521 npx playwright test --reporter=line
```

`set -euo pipefail` stays, so a failing test fails the check. The comments of the script are rewritten in English
(they are read by agents). The SSH tests (`npm run test:ssh`) are **not** added: their podman containers are shared
between clones.

### `docs/07-dev.md`

One sentence, in the section that lists the scripts: `TUNL_E2E_PORT=<port> npm run e2e` runs the suite on its own
server (a second clone, or a job).

## Pitfalls

- Port 1420 is the development server's and 1520 is used by the orchestrator: the check uses **1521**.
- `--strictPort` matters: without it Vite moves to the next free port and the suite waits for a server that is
  elsewhere.
- Do not change `testDir`, `projects`, `reporter` or the Chromium lookup of `playwright.config.ts`.
- `.devbox/check` must stay executable (`git ls-files -s .devbox/check` shows mode `100755`).
- Do not touch `e2e/`: no test is added or changed by this sheet.

## Contract tests

### `src/job-check.test.ts`

```ts
// T65: the check a job must pass before it is merged runs the e2e too, on a server of its own.
// The files are read through Vite (`?raw`), like `packaging.test.ts`: no Node API here.
import { expect, test } from "vitest";
import check from "../.devbox/check?raw";
import playwrightConfig from "../playwright.config.ts?raw";

test("the job check runs verify, then the e2e on a port of its own", () => {
  const verify = check.indexOf("npm run verify");
  const e2e = check.search(/TUNL_E2E_PORT=\d{4,5} npx playwright test/);
  expect(verify).toBeGreaterThan(-1);
  expect(e2e).toBeGreaterThan(verify);
  expect(check).toContain("TUNL_E2E_PORT=1521 ");
  expect(check).toContain("set -euo pipefail");
});

test("with TUNL_E2E_PORT the suite starts its own server and never reuses one", () => {
  expect(playwrightConfig).toContain("process.env.TUNL_E2E_PORT");
  expect(playwrightConfig).toContain("--strictPort");
  expect(playwrightConfig).toContain("reuseExistingServer: false");
  // Without the variable, the everyday run is unchanged.
  expect(playwrightConfig).toContain('command: "npm run dev"');
  expect(playwrightConfig).toContain("reuseExistingServer: true");
});
```

## Steps

1. The test: `node scripts/contract-tests.mjs T65`.
2. `playwright.config.ts`, then `TUNL_E2E_PORT=1521 npx playwright test e2e/home.spec.ts --reporter=line` (a short
   spec is enough to see the server start on 1521).
3. `.devbox/check`, then run it once in full: `bash .devbox/check` must end with code 0.
4. The sentence in `docs/07-dev.md`.
5. `npm run format`, `npm run review`, checkboxes, status, commit
   `ci: the job check runs the end-to-end tests on its own port (T65)`.

## Acceptance criteria

- [x] `npm run review` passes, and `node scripts/contract-tests.mjs T65 --check` prints `OK` everywhere.
- [x] `bash .devbox/check` ends with code 0, and its output shows the Playwright summary (`… passed`).
- [x] `npm run e2e` (without the variable) still uses port 1420.
- [x] `git ls-files -s .devbox/check` shows mode `100755`.
- [x] `git diff --stat` shows no file under `e2e/`, `src/features/` or `src-tauri/`.

## For Florian to look at

Nothing on screen. A job's check now takes several minutes more (the whole e2e suite ran in about 7 minutes on the
devbox on 2026-11-09).
