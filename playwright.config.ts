import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// Prefer a system Chromium (no browser download). CI can set TUNL_CHROMIUM or run `npx playwright install chromium`.
const systemChromium = ["/usr/bin/chromium-browser", "/usr/bin/chromium"].find((path) =>
  existsSync(path),
);
const executablePath = process.env.TUNL_CHROMIUM ?? systemChromium;

// TUNL_E2E_PORT: run the suite on its own Vite server, on that port, never reusing one (the job check, or a
// clone beside a running `npm run dev`).
const ownPort = process.env.TUNL_E2E_PORT;
const baseURL = `http://localhost:${ownPort ?? "1420"}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: [["list"]],
  use: {
    baseURL,
    locale: "en-US",
    colorScheme: "dark",
    trace: "retain-on-failure",
    launchOptions: executablePath ? { executablePath } : {},
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
  ],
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
});
