import { expect, test } from "./fixtures";

// Lane L3 pins: keyboard-only flows on the in-window menu/toolbar surfaces.
// Each test names the exact key sequence; on the unmodified base the
// arrow/roving/semantics assertions fail, demonstrating the barrier.

test("DrawingBar toolbar: one tab stop, arrows move and select, Home returns", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const bar = page.getByRole("toolbar", { name: "Draw", exact: true });
  const select = bar.getByRole("button", { name: "Select" });
  const line = bar.getByRole("button", { name: "Line" });
  await expect(select).toBeVisible();

  // Roving tabindex: only the tool in hand is a Tab stop.
  const stops = await bar.getByRole("button").evaluateAll((els) => els.filter((el) => el.tabIndex === 0).length);
  expect(stops, "exactly one tab stop in the Draw toolbar").toBe(1);

  await select.focus();
  await page.keyboard.press("ArrowRight");
  await expect(line).toBeFocused();
  await expect(line).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("drawing-tool")).toHaveText("line");

  await page.keyboard.press("Home");
  await expect(select).toBeFocused();
  await expect(select).toHaveAttribute("aria-pressed", "true");

  // Arrows wrap at both ends (APG toolbar): ← from the first tool takes the
  // last, → from the last takes the first.
  const text = bar.getByRole("button", { name: "Text" });
  await page.keyboard.press("ArrowLeft");
  await expect(text).toBeFocused();
  await expect(text).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("drawing-tool")).toHaveText("text");
  await page.keyboard.press("ArrowRight");
  await expect(select).toBeFocused();
  await expect(select).toHaveAttribute("aria-pressed", "true");
});

test("DrawingStyle toolbar: arrow keys move between its buttons", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const bar = page.getByRole("toolbar", { name: "Drawing style" });
  const color = bar.getByRole("button", { name: "Line color" });
  const thickness = bar.getByRole("button", { name: "Thickness" });
  await expect(color).toBeVisible();

  await color.focus();
  await page.keyboard.press("ArrowRight");
  await expect(thickness).toBeFocused();
});

test("Segmented exposes the selected segment to a screen reader (aria-pressed)", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("segmented-section");
  await expect(section.getByRole("button", { name: "Beta" })).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByRole("button", { name: "Alpha" })).toHaveAttribute("aria-pressed", "false");
  await section.getByRole("button", { name: "Gamma" }).click();
  await expect(section.getByRole("button", { name: "Gamma" })).toHaveAttribute("aria-pressed", "true");
  await expect(section.getByRole("button", { name: "Beta" })).toHaveAttribute("aria-pressed", "false");
});

test("TabBar: one tab stop in the tablist, arrows move focus and activate", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("tabbar-section");
  await section.getByRole("button", { name: "Add tab" }).click();
  await section.getByRole("button", { name: "Add tab" }).click();

  const tabs = section.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  const stops = await tabs.evaluateAll((els) => els.filter((el) => el.tabIndex === 0).length);
  expect(stops, "exactly one tab stop in the tablist").toBe(1);
  await expect(tabs.nth(2)).toHaveAttribute("aria-selected", "true");

  await tabs.nth(2).focus();
  await page.keyboard.press("ArrowLeft");
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute("aria-selected", "true");
});

test("Navigator tree: selected row is a treeitem a screen reader can follow by arrows", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const tree = page.getByRole("tree", { name: "Project" });
  await expect(tree).toBeVisible();

  const table = page.getByRole("treeitem", { name: /Dose Groups/ });
  await expect(table).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("treeitem", { name: /T-test/ })).toHaveAttribute("aria-selected", "false");
  const tableId = await table.getAttribute("id");
  expect(tableId, "the selected row carries an id").toBeTruthy();
  await expect(tree).toHaveAttribute("aria-activedescendant", tableId as string);

  await tree.focus();
  await page.keyboard.press("ArrowDown");
  const ttest = page.getByRole("treeitem", { name: /T-test/ });
  await expect(ttest).toHaveAttribute("aria-selected", "true");
  const ttestId = await ttest.getAttribute("id");
  expect(ttestId, "the T-test row carries an id").toBeTruthy();
  await expect(tree).toHaveAttribute("aria-activedescendant", ttestId as string);

  // The disclosure announces its state.
  await expect(page.getByRole("button", { name: "Collapse" }).first()).toHaveAttribute("aria-expanded", "true");
});

test("Side panel resize edge is a keyboard separator (arrows widen)", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("sidebar-section");
  const separator = section.getByRole("separator").first();
  await expect(separator).toBeVisible();

  const aside = section.locator("aside");
  const before = (await aside.boundingBox())?.width ?? 0;
  await separator.focus();
  await page.keyboard.press("ArrowRight");
  // The panel animates its width (200ms), so poll rather than sampling once.
  await expect
    .poll(async () => (await aside.boundingBox())?.width ?? 0, {
      message: "sidebar widened by the arrow key",
      timeout: 5000,
    })
    .toBeGreaterThan(before);
});

test("StatusBar Linked sheets is a menu button (aria-haspopup/expanded)", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  // FINDING (pinned-only half): the menu itself is a native popup
  // (popupMenu in src/native.ts returns at once in the web build), so in
  // the web build Enter opens nothing; in the Tauri app the OS menu owns
  // the keys. What the web can and must expose is the button semantics.
  const button = page.getByRole("button", { name: "Go to a linked sheet" });
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute("aria-haspopup", "menu");
  await expect(button).toHaveAttribute("aria-expanded", "false");
});

test("Picker dialog: arrows move, Home/End jump, Esc closes and refocuses the invoker, Enter picks", async ({
  page,
}) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const invoker = page.getByRole("button", { name: "Open picker" });
  await invoker.click();

  const dialog = page.getByRole("dialog", { name: "Pick one" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Alpha" })).toBeFocused();

  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("button", { name: "Beta" })).toBeFocused();

  await page.keyboard.press("End");
  await expect(dialog.getByRole("button", { name: "Gamma" })).toBeFocused();

  await page.keyboard.press("Home");
  await expect(dialog.getByRole("button", { name: "Alpha" })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(invoker).toBeFocused();

  await invoker.click();
  await dialog.getByRole("button", { name: "Alpha" }).focus();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("picked")).toHaveText("beta");
});

test("Results tab strip: one tab stop, arrows switch tabs, Tabs button is wired to its checklist", async ({
  page,
}) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("results-section");
  const normality = section.getByRole("tab", { name: "Normality" });
  const bestFit = section.getByRole("tab", { name: "Best-fit values" });
  await expect(normality).toBeVisible();

  const stops = await section
    .getByRole("tab")
    .evaluateAll((els) => els.filter((el) => el.tabIndex === 0).length);
  expect(stops, "exactly one tab stop in the results tab strip").toBe(1);

  await normality.focus();
  await page.keyboard.press("ArrowRight");
  await expect(bestFit).toBeFocused();
  await expect(bestFit).toHaveAttribute("aria-selected", "true");
  await expect(section.getByText("EC50")).toBeVisible();

  const tabsButton = section.getByRole("button", { name: "Tabs", exact: true });
  await expect(tabsButton).toHaveAttribute("aria-expanded", "false");
  const controls = await tabsButton.getAttribute("aria-controls");
  expect(controls, "Tabs button names its checklist").toBeTruthy();
  await tabsButton.click();
  await expect(tabsButton).toHaveAttribute("aria-expanded", "true");
  await expect(section.locator(`#${controls}`)).toBeVisible();
});

test("At 200% zoom (640x360) the picker dialog fits the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 360 });
  await page.goto("/tests/ui/menus-toolbars.html");
  await page.getByRole("button", { name: "Open picker" }).click();
  const dialog = page.getByRole("dialog", { name: "Pick one" });
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(640);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(360);
});
