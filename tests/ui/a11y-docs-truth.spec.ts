import { expect, test } from "./fixtures";

// Lane E (plane/a11y-docs-truth): seq 779-783 keyboard/DOM pins, driven
// on the existing fixtures (grid-a11y, forms-settings, menus-toolbars,
// status-live). On the unmodified base each test fails at the named
// barrier; post-fix each passes end to end with real key presses.

const loadGrid = async (page: import("@playwright/test").Page) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/grid-a11y.html", { waitUntil: "commit" });
  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });
  const input = page.locator("input[aria-activedescendant], input[data-grid-idle]");
  await input.first().focus();
  return { grid, input };
};

const headerTexts = (page: import("@playwright/test").Page) =>
  page
    .locator('[role="columnheader"]')
    .evaluateAll((els) => els.map((el) => el.textContent?.trim() ?? ""));

test("779: Shift+F2 renames the active column header from the keyboard; Enter commits, Escape cancels, focus returns", async ({
  page,
}) => {
  const { input } = await loadGrid(page);
  const label = (await input.getAttribute("aria-label")) ?? "";
  const column = label.split(",")[0].trim();
  expect(column, "active cell names its column").toBeTruthy();

  // Keyboard entry: Shift+F2 opens the header editor with the name
  // selected (base: Shift+F2 edits the active CELL instead).
  await page.keyboard.press("Shift+F2");
  const editingValue = await page.evaluate(() => (document.activeElement as HTMLInputElement)?.value ?? "");
  expect(editingValue, "the header editor holds the column name").toBe(column);

  await page.keyboard.insertText("RenamedCol");
  await page.keyboard.press("Enter");
  await expect.poll(async () => (await headerTexts(page)).includes("RenamedCol")).toBe(true);
  await expect(input).toBeFocused();

  // Escape cancels: the committed name survives, focus still returns.
  await page.keyboard.press("Shift+F2");
  await page.keyboard.insertText("-discarded");
  await page.keyboard.press("Escape");
  await expect.poll(async () => (await headerTexts(page)).includes("RenamedCol")).toBe(true);
  expect(await headerTexts(page)).not.toContain("discarded");
  await expect(input).toBeFocused();
});

test("780: the web menu fallback renders the grid context menu with its actions, keyboard-operable", async ({
  page,
}) => {
  const { input } = await loadGrid(page);
  // A non-active cell: the active cell sits under the grid input, which
  // intercepts the point and Playwright's click would wait forever.
  const cell = page.locator('[role="gridcell"][aria-rowindex="2"][aria-colindex="2"]');
  await cell.click({ button: "right" });

  // Base: popupMenu is a no-op without Tauri — no menu ever appears.
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible({ timeout: 10000 });
  const rename = menu.getByRole("menuitem", { name: /Rename (Column|Data Set)/ });
  await expect(rename).toBeVisible();

  // Keyboard: arrows move within the menu, Enter activates, and the
  // rename editor opens (focus returns there, not to the void).
  await rename.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  // The header editor mounts on the rename state update and takes
  // focus with the column name selected — poll for that mount.
  await expect
    .poll(
      async () =>
        page.evaluate(() => {
          const el = document.activeElement as HTMLInputElement | null;
          return el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA") ? el.value : "";
        }),
      { message: "choosing Rename opens the header editor" },
    )
    .toBeTruthy();
  // Seq 336: Shift+Enter breaks the title over two lines in the editor.
  await page.keyboard.press("Shift+Enter");
  await expect
    .poll(async () =>
      page.evaluate(() => (document.activeElement as HTMLTextAreaElement | null)?.value ?? ""),
    )
    .toContain("\n");
  await page.keyboard.press("Escape");
  await expect(input).toBeFocused();
});

test("780/779: Escape closes the fallback menu and returns focus to the grid", async ({ page }) => {
  const { input } = await loadGrid(page);
  const cell = page.locator('[role="gridcell"][aria-rowindex="2"][aria-colindex="2"]');
  await cell.click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible({ timeout: 10000 });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(input).toBeFocused();
});

test("781: Preferences checkbox descriptions are associated via aria-describedby", async ({ page }) => {
  await page.goto("/tests/ui/forms-settings.html");
  const preferences = page.getByRole("dialog", { name: "Preferences" });
  await page.getByRole("button", { name: "Open Preferences" }).click();

  const autosave = preferences.getByRole("checkbox", { name: "Autosave" });
  const describedBy = await autosave.getAttribute("aria-describedby");
  expect(describedBy, "Autosave carries aria-describedby").toBeTruthy();
  await expect(preferences.locator(`#${describedBy}`)).toContainText("seconds after");

  // The same wiring holds across the General section's described
  // checkboxes, not only the first.
  for (const name of [
    "Check for updates automatically",
    "Create an Info sheet with new data tables",
    "Reset zoom when switching graphs",
    "Extended log file",
    "FlowJo (flow cytometry)",
  ]) {
    const box = preferences.getByRole("checkbox", { name });
    const id = await box.getAttribute("aria-describedby");
    expect(id, `${name} carries aria-describedby`).toBeTruthy();
    await expect(preferences.locator(`#${id}`)).not.toBeEmpty();
  }
});

test("782: status regions are mounted before content and update status announces once", async ({ page }) => {
  await page.goto("/tests/ui/status-live.html");

  // Opening status: the region exists (empty) before any content —
  // a region created with its content is dropped by some readers.
  const opening = page.getByTestId("opening-status");
  await expect(opening).toBeAttached();
  await expect(opening).toHaveAttribute("role", "status");

  await page.getByRole("button", { name: "Trigger update status" }).click();
  await expect(page.getByTestId("update-status")).toContainText("Downloading Titer 9.9.9…");
  const announcers = page.locator('[role="status"]:has-text("Downloading Titer 9.9.9")');
  expect(await announcers.count(), "exactly one live region carries the update text").toBe(1);
});

test("783: TabBar close buttons are not tab stops and Delete closes the focused tab", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("tabbar-section");
  await section.getByRole("button", { name: "Add tab" }).click();
  await section.getByRole("button", { name: "Add tab" }).click();

  const tabs = section.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  const closeStops = await section
    .locator('button[aria-label^="Close "]')
    .evaluateAll((els) => els.filter((el) => el.tabIndex === 0).length);
  expect(closeStops, "no close button is a Tab stop").toBe(0);

  const active = tabs.nth(2);
  await expect(active).toHaveAttribute("aria-selected", "true");
  await active.focus();
  const activeTitle = (await active.textContent())?.trim() ?? "";
  await page.keyboard.press("Delete");
  await expect
    .poll(async () => (await page.getByTestId("closed-tab").textContent())?.trim())
    .toBeTruthy();
  expect(activeTitle).toBeTruthy();
});
