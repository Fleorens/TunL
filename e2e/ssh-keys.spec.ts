// T62: SSH keys are listed in Settings › SSH and generated from there or from the editor.
// Mock: deploy_rsa, id_ed25519 (florian@devbox) and old_laptop (public key only) in ~/.ssh.
import { expectSaneUi } from "./support/sanity.ts";
import { expect, type Page, test } from "./support/test.ts";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
});

function settings(page: Page) {
  return page.getByRole("region", { name: "Settings", exact: true });
}

function generator(page: Page) {
  return page.getByRole("dialog", { name: "Generate an SSH key" });
}

async function openSsh(page: Page) {
  await page.keyboard.press("Control+,");
  await settings(page)
    .getByRole("navigation")
    .getByRole("button", { name: "SSH", exact: true })
    .click();
}

test("Settings list the keys of ~/.ssh", async ({ page }) => {
  await openSsh(page);
  await expect(settings(page).getByText("id_ed25519", { exact: true })).toBeVisible();
  await expect(settings(page).getByText("florian@devbox")).toBeVisible();
  await expect(settings(page).getByText("public key only")).toHaveCount(1);
  await expect(
    settings(page).getByRole("button", { name: "Copy the public key of deploy_rsa" }),
  ).toBeVisible();
  await expectSaneUi(page);
});

test("a key is generated with a free default name and a confirmed passphrase", async ({ page }) => {
  await openSsh(page);
  await settings(page).getByRole("button", { name: "Generate a key…" }).click();
  const dialog = generator(page);
  await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("id_ed25519_2");
  await expect(dialog.getByText("anyone who can read the file can use the key")).toBeVisible();
  await expectSaneUi(page);

  await dialog.getByRole("textbox", { name: "File name" }).fill("id_ed25519");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog.getByText("A file with this name already exists in ~/.ssh.")).toBeVisible();

  await dialog.getByRole("textbox", { name: "File name" }).fill("work");
  await dialog.getByLabel("Passphrase", { exact: true }).fill("one");
  await dialog.getByLabel("Confirm the passphrase", { exact: true }).fill("two");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog.getByText("The two passphrases differ.")).toBeVisible();

  await dialog.getByLabel("Confirm the passphrase", { exact: true }).fill("one");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Key created: ~/.ssh/work")).toBeVisible();
  await expect(settings(page).getByText("work", { exact: true })).toBeVisible();
});

test("the editor generates a key and fills its path", async ({ page }) => {
  await page.keyboard.press("Control+Shift+N");
  const editor = page.getByRole("dialog");
  await editor.getByRole("tab", { name: "Authentication" }).click();
  await editor.getByRole("radio", { name: "Private key", exact: true }).click();
  await editor.getByRole("button", { name: "Generate…" }).click();

  const dialog = generator(page);
  await dialog.getByRole("textbox", { name: "File name" }).fill("lab");
  await dialog.getByRole("button", { name: "Generate", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel("Key path", { exact: true })).toHaveValue("~/.ssh/lab");
});
