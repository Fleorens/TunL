// T66: in a split tab, a saved command goes to the pane it was asked from (its menu) or to the focused pane
// (the palette), never to another one. Mock: "Disk usage" (`df -h`) is offered everywhere.
import { expect, type Locator, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openSplitNas(page: Page): Promise<Locator> {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2)).toContainText("Welcome to nas");
  return tab;
}

function screen(tab: Locator, index: number): Locator {
  return tab.getByRole("group", { name: `Pane ${index} of 2` }).locator(".xterm-rows");
}

test("the menu of the second pane sends the command to that pane", async ({ page }) => {
  const tab = await openSplitNas(page);
  // `force`: xterm's DOM renderer makes `.xterm-rows` `pointer-events: none` (see e2e/terminal.spec.ts).
  await screen(tab, 2).click({ button: "right", force: true });
  await page.getByRole("menu").getByRole("menuitem", { name: "Saved commands" }).hover();
  await page.getByRole("menuitem", { name: "Disk usage" }).click();

  await expect(screen(tab, 2)).toContainText("df -h");
  await expect(screen(tab, 1)).not.toContainText("df -h");
});

test("the palette sends the command to the focused pane", async ({ page }) => {
  const tab = await openSplitNas(page);
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await page.getByRole("option", { name: "Send: Disk usage" }).click();

  await expect(screen(tab, 2)).toContainText("df -h");
  await expect(screen(tab, 1)).not.toContainText("df -h");
});
