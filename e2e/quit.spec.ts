// T69b: the Close button of the TunL title bar asks before ending live sessions, and closes at once otherwise.
// In the mock, a closed window is `<html data-window-closed="true">`.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+,");
  const settings = page.getByRole("region", { name: "Settings", exact: true });
  await settings.getByRole("navigation").getByRole("button", { name: "Appearance" }).click();
  await settings.getByRole("combobox", { name: "Title bar" }).click();
  await page.getByRole("option", { name: "TunL", exact: true }).click();
});

function closeWindow(page: Page) {
  return page
    .getByRole("banner")
    .getByRole("group", { name: "Window controls" })
    .getByRole("button", { name: "Close window" });
}

test("with nothing open, the window closes at once", async ({ page }) => {
  await closeWindow(page).click();
  await expect(page.locator("html")).toHaveAttribute("data-window-closed", "true");
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("with a session open, closing asks first; Cancel stays, Quit closes", async ({ page }) => {
  await page.getByRole("complementary").getByRole("button", { name: /^nas/ }).first().dblclick();
  const tab = page.getByRole("region", { name: "nas", exact: true });
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");

  await closeWindow(page).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toContainText("Quit TunL?");
  await expect(confirm).toContainText("1 session is open and will be closed.");
  await expectSaneUi(page);
  await confirm.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-window-closed", "true");
  await expect(tab.locator(".xterm-rows")).toContainText("Welcome to nas");

  await closeWindow(page).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Quit", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-window-closed", "true");
});
