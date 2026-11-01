// T62b: a public key is installed from the connection menu, once, then the connection can switch to it.
// Mock: nas signs in with the agent; the keys of T62's mock; the first install of a key on a host adds it.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

async function menuOf(page: Page, name: string) {
  await page
    .getByRole("complementary")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .first()
    .click({ button: "right" });
  return page.getByRole("menu");
}

test("a key is installed once, then the connection switches to it", async ({ page }) => {
  await (await menuOf(page, "nas"))
    .getByRole("menuitem", { name: "Install a public key…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Install a public key on nas" });
  await expect(dialog.getByRole("combobox", { name: "Key" })).toContainText("id_ed25519");
  await expectSaneUi(page);

  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("Key added to ~/.ssh/authorized_keys on nas.");
  await dialog.getByRole("button", { name: "Use this key for nas" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("nas now signs in with ~/.ssh/id_ed25519.")).toBeVisible();

  await (await menuOf(page, "nas"))
    .getByRole("menuitem", { name: "Install a public key…" })
    .click();
  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("This key was already on nas.");
  await expect(dialog.getByRole("button", { name: "Use this key for nas" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await (await menuOf(page, "nas")).getByRole("menuitem", { name: "Edit" }).click();
  const editor = page.getByRole("dialog");
  await editor.getByRole("tab", { name: "Authentication" }).click();
  await expect(editor.getByRole("radio", { name: "Private key", exact: true })).toBeChecked();
  await expect(editor.getByLabel("Key path", { exact: true })).toHaveValue("~/.ssh/id_ed25519");
});

test("a public key alone can be installed, but not used", async ({ page }) => {
  await (await menuOf(page, "pi-hole"))
    .getByRole("menuitem", { name: "Install a public key…" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Install a public key on pi-hole" });
  await dialog.getByRole("combobox", { name: "Key" }).click();
  await page.getByRole("option", { name: /old_laptop/ }).click();
  await dialog.getByRole("button", { name: "Install", exact: true }).click();
  await expect(dialog).toContainText("Key added to ~/.ssh/authorized_keys on pi-hole.");
  await expect(dialog.getByRole("button", { name: /^Use this key/ })).toHaveCount(0);
});

test("the menu offers it on SSH connections only", async ({ page }) => {
  const menu = await menuOf(page, "ad-01");
  await expect(menu.getByRole("menuitem", { name: "Connect" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Install a public key…" })).toHaveCount(0);
});
