// T64b: a terminal tab splits into panes side by side or stacked; keys go to the focused pane, a pane keeps what it
// showed when the layout around it changes, and the handle between two panes resizes them.
import { expectSaneUi } from "./support/sanity.ts";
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

function screen(tab: Locator, index: number, count: number): Locator {
  return pane(tab, index, count).locator(".xterm-rows");
}

async function run(page: Page, command: string) {
  await page.keyboard.type(command);
  await page.keyboard.press("Enter");
}

test("Ctrl+Shift+D and Ctrl+Shift+S split the tab, each pane its own shell", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 2)).toContainText("Welcome to nas");
  await expect(pane(tab, 2, 2)).toHaveAttribute("data-active", "true");

  await page.keyboard.press("Control+Shift+S");
  await expect(screen(tab, 3, 3)).toContainText("Welcome to nas");
  await expect(page.getByRole("tab")).toHaveCount(1);
  await expect(tab.getByRole("separator")).toHaveCount(2);

  const one = await pane(tab, 1, 3).boundingBox();
  const two = await pane(tab, 2, 3).boundingBox();
  const three = await pane(tab, 3, 3).boundingBox();
  if (!one || !two || !three) throw new Error("a pane is not laid out");
  expect(two.x).toBeGreaterThan(one.x);
  expect(three.y).toBeGreaterThan(two.y);
  await expectSaneUi(page);
});

test("keys go to the focused pane; Ctrl+Alt+arrows and a click move the focus", async ({
  page,
}) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");

  await run(page, "echo on-the-right");
  await expect(screen(tab, 2, 2)).toContainText("echo on-the-right");
  await expect(screen(tab, 1, 2)).not.toContainText("on-the-right");

  await page.keyboard.press("Control+Alt+ArrowLeft");
  await expect(pane(tab, 1, 2)).toHaveAttribute("data-active", "true");
  await run(page, "echo on-the-left");
  await expect(screen(tab, 1, 2)).toContainText("echo on-the-left");
  await expect(screen(tab, 2, 2)).not.toContainText("on-the-left");

  // xterm sets `pointer-events: none` on its rows: the click lands on the pane's screen, under them.
  await screen(tab, 2, 2).click({ force: true });
  await expect(pane(tab, 2, 2)).toHaveAttribute("data-active", "true");
  await expect(pane(tab, 1, 2)).toHaveAttribute("data-active", "false");
});

test("a pane keeps what it showed when the layout around it changes", async ({ page }) => {
  const tab = await openNas(page);
  await run(page, "echo kept");
  await expect(tab.locator(".xterm-rows")).toContainText("echo kept");

  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 2)).toContainText("echo kept");

  await page.keyboard.press("Control+Alt+ArrowLeft");
  await page.keyboard.press("Control+Shift+S");
  await expect(screen(tab, 2, 3)).toContainText("Welcome to nas");
  await expect(screen(tab, 1, 3)).toContainText("echo kept");
});

test("the handle between two panes resizes them", async ({ page }) => {
  const tab = await openNas(page);
  await page.keyboard.press("Control+Shift+D");
  await expect(screen(tab, 2, 2)).toContainText("Welcome to nas");
  const before = await pane(tab, 1, 2).boundingBox();
  const handle = await tab.getByRole("separator").boundingBox();
  if (!before || !handle) throw new Error("the panes are not laid out");

  const y = handle.y + handle.height / 2;
  await page.mouse.move(handle.x + handle.width / 2, y);
  await page.mouse.down();
  await page.mouse.move(handle.x + handle.width / 2 + 120, y, { steps: 6 });
  await page.mouse.up();
  await expect
    .poll(async () => (await pane(tab, 1, 2).boundingBox())?.width ?? 0)
    .toBeGreaterThan(before.width + 80);
});

test("F1 and the tab menu offer the splits", async ({ page }) => {
  await openNas(page);
  await page.keyboard.press("F1");
  const help = page.getByRole("dialog");
  for (const label of ["Split right", "Split down", "Next pane", "Previous pane"]) {
    await expect(help.getByText(label, { exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");

  await page.getByRole("tab", { name: /nas/ }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Split down" }).click();
  await expect(page.getByRole("group", { name: "Pane 2 of 2" })).toBeVisible();
});
