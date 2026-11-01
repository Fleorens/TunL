// T61b: saved commands go to the terminal from the palette or the terminal menu, never run on their own, and are
// managed in Settings. Mock: "Disk usage" (everywhere), "Restart nginx" (Production), "Pi-hole status" (pi-hole,
// two lines); the mock shell takes a bracketed paste.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function openTerminal(page: Page, name: string) {
  await page
    .getByRole("complementary")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .dblclick();
  const screen = page.getByRole("region", { name, exact: true }).locator(".xterm-rows");
  await expect(screen).toContainText(`Welcome to ${name}`);
  return screen;
}

test("the palette offers the tab's commands and sends one without running it", async ({ page }) => {
  const screen = await openTerminal(page, "nas");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: /^Send: / })).toHaveCount(1);
  await page.getByRole("option", { name: "Send: Disk usage" }).click();

  await expect(screen).toContainText("$ df -h");
  await page.waitForTimeout(300);
  await expect(screen).not.toContainText("command not found");
});

test("the terminal menu sends a two-line command as one paste", async ({ page }) => {
  const screen = await openTerminal(page, "pi-hole");
  // `force`: xterm's DOM renderer makes `.xterm-rows` `pointer-events: none` (see e2e/terminal.spec.ts).
  await screen.click({ button: "right", force: true });
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem", { name: "Copy" })).toBeDisabled();
  await expect(menu.getByRole("menuitem", { name: "Paste" })).toBeVisible();
  await menu.getByRole("menuitem", { name: "Saved commands" }).hover();
  await expect(page.getByRole("menuitem", { name: "Restart nginx" })).toHaveCount(0);
  await expectSaneUi(page);
  await page.getByRole("menuitem", { name: "Pi-hole status" }).click();

  await expect(screen).toContainText("pihole status");
  await expect(screen).toContainText("pihole -c -e");
  await page.waitForTimeout(300);
  await expect(screen).not.toContainText("command not found");
});

test("a command created in Settings is offered on its connection only", async ({ page }) => {
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings
    .getByRole("navigation")
    .getByRole("button", { name: "Saved commands", exact: true })
    .click();
  await expect(settings.getByText("never put a password in one")).toBeVisible();
  await expect(settings.getByText("Disk usage", { exact: true })).toBeVisible();
  await settings.getByRole("button", { name: "New command" }).click();

  const dialog = page.getByRole("dialog");
  await expectSaneUi(page);
  await dialog.getByRole("textbox", { name: "Name" }).fill("Uptime");
  await dialog.getByRole("textbox", { name: "Command" }).fill("uptime");
  await dialog.getByRole("radio", { name: "Only on…" }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog.getByText("Choose at least one connection or group.")).toBeVisible();
  await dialog.getByRole("checkbox", { name: "nas", exact: true }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(settings.getByText("Uptime", { exact: true })).toBeVisible();

  await openTerminal(page, "nas");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: "Send: Uptime" })).toBeVisible();
  await page.keyboard.press("Escape");

  await openTerminal(page, "pi-hole");
  await page.keyboard.press("Control+Shift+P");
  await page.getByRole("dialog").getByRole("combobox").fill("send");
  await expect(page.getByRole("option", { name: "Send: Pi-hole status" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Send: Uptime" })).toHaveCount(0);
});

test("deleting a command asks first", async ({ page }) => {
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings
    .getByRole("navigation")
    .getByRole("button", { name: "Saved commands", exact: true })
    .click();
  await settings.getByRole("button", { name: "Delete Disk usage" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Delete the command “Disk usage”?");
  await confirm.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(settings.getByText("Disk usage", { exact: true })).toHaveCount(0);
});
