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
