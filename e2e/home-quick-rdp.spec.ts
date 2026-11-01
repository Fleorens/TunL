// T63: an RDP address in the home quick connect field opens an RDP tab at once; no connection is saved.
import { expect, test } from "./support/test.ts";

test("an RDP address in the home field opens an RDP tab, nothing saved", async ({ page }) => {
  await page.goto("/");
  await page.keyboard.press("Control+Shift+W");
  await page.keyboard.press("Control+Shift+W");
  await expect(page.getByRole("tab")).toHaveCount(0);

  const field = page.getByPlaceholder("user@host[:port] — quick connect");
  await field.fill("rdp://admin@10.0.0.9");
  await field.press("Enter");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("tab", { selected: true })).toContainText("admin@10.0.0.9");

  const card = page.getByRole("region", { name: "Remote desktop admin@10.0.0.9" });
  await expect(card).toContainText("Session open");
  await expect(card).toContainText("admin@10.0.0.9:3389");
  await expect(page.getByRole("button", { name: "Edit connection" })).toHaveCount(0);
  await expect(
    page.getByRole("complementary").getByRole("button", { name: /^admin@10\.0\.0\.9/ }),
  ).toHaveCount(0);
});
