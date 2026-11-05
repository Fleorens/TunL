// T64c: Ctrl+Shift+W closes the focused pane, then the tab; a pane that ends reconnects alone; the tab's dot and
// the status bar follow the focused pane.
import { expect, type Locator, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openNas(page: Page): Promise<Locator> {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");
  return tab;
}

function pane(tab: Locator, index: number, count: number): Locator {
  return tab.getByRole("group", { name: `Pane ${index} of ${count}` });
}

async function run(page: Page, command: string) {
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

function dot(page: Page, name: string): Locator {
  return page.getByRole("tab", { selected: true }).getByRole("img", { name });
}

test("Ctrl+Shift+W closes the focused pane, then the tab with its last pane", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await page.keyboard.press("Control+Shift+W");
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Close this pane of nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(tab.getByRole("group", { name: /^Pane/ })).toHaveCount(0);
  await expect(tab.locator(".xterm-rows")).toHaveCount(1);
  await expect(page.getByRole("tab")).toHaveCount(1);

  await page.keyboard.press("Control+Shift+W");
  await expect(confirm).toContainText("Close nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);
});

test("closing the first pane keeps the tab with the other one", async ({ page }) => {
  const tab = await openNas(page);
  await run(page, "echo first");
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");
  await run(page, "echo second");
  await page.keyboard.press("Control+Alt+ArrowLeft");
  await page.keyboard.press("Control+Shift+W");
  await page.getByRole("alertdialog").getByRole("button", { name: "Close", exact: true }).click();

  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(tab.locator(".xterm-rows")).toHaveCount(1);
  await expect(tab.locator(".xterm-rows")).toContainText("echo second");
  await expect(tab.locator(".xterm-rows")).not.toContainText("echo first");
  await expect(dot(page, "Online")).toBeVisible();
});

test("a pane that ends reconnects alone; the dot and the status bar follow it", async ({
  page,
}) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");
  await expect(page.getByRole("contentinfo")).toContainText("2 active sessions");

  await run(page, "exit");
  await expect(pane(tab, 2, 2)).toContainText("Session ended");
  await expect(dot(page, "Offline")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("1 active session");
  await expect(pane(tab, 1, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await pane(tab, 2, 2).getByRole("button", { name: "Reconnect" }).click();
  await expect(pane(tab, 2, 2).getByText("Session ended")).toHaveCount(0);
  await expect(dot(page, "Online")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toContainText("2 active sessions");
});

test("closing a split tab from its menu asks once, for all its panes", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(pane(tab, 2, 2).locator(".xterm-rows")).toContainText("Welcome to nas");

  await page.getByRole("tab", { name: /nas/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Close tab" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Close nas?");
  await confirm.getByRole("button", { name: "Close", exact: true }).click();
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).not.toContainText("active session");
});
