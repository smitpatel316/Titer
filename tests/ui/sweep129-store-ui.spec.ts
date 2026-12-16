import { expect, test } from "./fixtures";

// Sweep 129 store/UI lane, UI-surface pins: L1 preview thumbnail keyed
// by graph, L3 TabBar keyboard-close focus, L6 UniversalModal filter
// keyboard + live count, L7 duplicate-rename refocus. On the
// unmodified base each fails at the named barrier.

test("L3: Delete closes the focused tab and focus lands on the tab taking its place", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  const section = page.getByTestId("tabbar-section");
  await section.getByRole("button", { name: "Add tab" }).click();
  await section.getByRole("button", { name: "Add tab" }).click();

  const tabs = section.getByRole("tab");
  await expect(tabs).toHaveCount(3);
  await tabs.nth(1).focus();
  await page.keyboard.press("Delete");

  await expect(tabs).toHaveCount(2);
  // Base: the focused element unmounted and focus fell to <body>.
  const focused = await page.evaluate(() => document.activeElement?.getAttribute("role") ?? document.activeElement?.tagName);
  expect(focused, "focus is on a tab, not body").toBe("tab");
});

test("L6: filter ArrowDown reaches the list, Enter picks, count is a live region", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  await page.getByRole("button", { name: "Open filter picker" }).click();
  const dialog = page.getByRole("dialog", { name: "Pick a fruit" });
  const filter = dialog.getByLabel("Filter options");
  await expect(filter).toBeFocused();

  await filter.fill("ap");
  // The match count announces (role=status), it is not a silent <p>.
  await expect(dialog.getByRole("status")).toContainText("3 of 10 matches");

  // ArrowDown from the filter focuses the first match (base: dead key).
  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("button", { name: "Apple" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(dialog.getByRole("button", { name: "Apricot" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("filter-picked")).toHaveText("apricot");
});

test("L6: Enter in the filter picks the current match", async ({ page }) => {
  await page.goto("/tests/ui/menus-toolbars.html");
  await page.getByRole("button", { name: "Open filter picker" }).click();
  const dialog = page.getByRole("dialog", { name: "Pick a fruit" });
  const filter = dialog.getByLabel("Filter options");
  await filter.fill("ban");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("filter-picked")).toHaveText("banana");
});

test("L7: duplicate rename alert returns focus to the editor", async ({ page }) => {
  page.on("dialog", (d) => void d.accept());
  await page.goto("/tests/ui/menus-toolbars.html");
  const sidebar = page.getByTestId("sidebar-section");
  const tree = sidebar.getByRole("tree", { name: "Project" });
  await tree.focus();
  // Enter renames the active sheet (Dose Groups); "Notes" is its
  // sibling info sheet's name, so the rename is refused loudly.
  await page.keyboard.press("Enter");
  const editor = sidebar.getByLabel("Name", { exact: true });
  await expect(editor).toBeFocused();
  await editor.fill("Notes");
  await page.keyboard.press("Enter");
  // Base: editor stayed mounted but unfocused after the alert.
  await expect(editor).toBeFocused({ timeout: 10000 });
  await expect(editor).toHaveValue("Notes");
  // Escape cancels from the keyboard again.
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
});

test("L1: keyboard navigation from a graph to a table drops the graph thumbnail", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/navigator-zoom2.html");
  // Warm the thumbnail: hover the graph row until its picture renders.
  const graphRow = page.getByRole("treeitem", { name: /Individual values|Individual/ }).first();
  await graphRow.hover();
  const card = page.getByRole("tooltip", { name: /Preview of/ });
  await expect(card.locator("img")).toBeVisible({ timeout: 30000 });
  await page.mouse.move(10, 10);
  await expect(card).toBeHidden();

  // Keyboard: the active row is the graph; ArrowDown moves to Beta
  // Data (a table). Base: the card kept the graph's picture under the
  // table's name.
  const tree = page.getByRole("tree", { name: "Project" });
  await tree.focus();
  await page.keyboard.press("ArrowDown");
  const tableCard = page.getByRole("tooltip", { name: /Preview of Beta Data/ });
  await expect(tableCard).toBeVisible({ timeout: 10000 });
  await expect(tableCard.locator("img")).toHaveCount(0);
});
