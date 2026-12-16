// Plane Round 7 lane E — keyboard-only deep walk pins (semantics-tree
// evidence; no VoiceOver run is claimed — VoiceOver is unavailable here,
// so every assertion is Playwright keyboard input + ARIA/DOM state).
//
// FAIL on round base c122cf5d, PASS on lane head:
//  1. Navigator tree: Home/End jump to first/last row; Alt+ArrowDown
//     reorders the active table among its siblings and announces it
//     (the pointer-drag reorder had no keyboard equivalent; Alt was
//     guarded out of the tree handler entirely).
//  2. Figure empty cell: a role=button stop that opened its menu only on
//     ContextMenu/Shift+F10. Enter and Space now open the cell menu.
//  3. Variable Types levels: the disclosure exposes aria-expanded and
//     the selected level exposes aria-pressed (the state the keyboard
//     Top/Up/Down/Bottom reorder acts on).
import { expect, test, type Page } from "./fixtures";

const treeNames = async (page: Page) =>
  page
    .getByRole("treeitem")
    .evaluateAll((els) => els.map((el) => (el.getAttribute("aria-label") ?? el.textContent ?? "").trim()));

test("navigator tree: Home/End jump, Alt+ArrowDown reorders tables and announces", async ({ page }) => {
  test.setTimeout(120000);
  await page.goto("/tests/ui/navigator-zoom2.html", { waitUntil: "commit" });
  const tree = page.getByRole("tree", { name: "Project" });
  await expect(page.getByRole("treeitem", { name: /Alpha Data/ })).toBeVisible({ timeout: 120000 });
  const before = (await treeNames(page)).filter((n) => /Data|XY|Figure/.test(n));
  expect(before.slice(0, 3)).toEqual([expect.stringContaining("Alpha"), expect.stringContaining("Beta"), expect.stringContaining("Gamma")]);

  // Keyboard-only: focus the tree itself (the roving list), then drive it.
  await tree.focus();
  await expect(tree).toBeFocused();
  await page.keyboard.press("Home");
  await expect(page.getByRole("treeitem", { name: /Alpha Data/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("End");
  await expect(page.getByRole("treeitem", { name: /Figure 1/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Home");
  await expect(page.getByRole("treeitem", { name: /Alpha Data/ })).toHaveAttribute("aria-selected", "true");

  // Alt+ArrowDown: the keyboard equivalent of dragging Alpha below Beta.
  await page.keyboard.press("Alt+ArrowDown");
  const after = (await treeNames(page)).filter((n) => /Data|XY|Figure/.test(n));
  expect(after.slice(0, 3)).toEqual([expect.stringContaining("Beta"), expect.stringContaining("Alpha"), expect.stringContaining("Gamma")]);
  await expect(page.getByTestId("sidebar-announcer")).toContainText(/Alpha Data moved down/);
  // Selection stays on the moved row; Alt+ArrowUp moves it back.
  await expect(page.getByRole("treeitem", { name: /Alpha Data/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Alt+ArrowUp");
  const restored = (await treeNames(page)).filter((n) => /Data|XY|Figure/.test(n));
  expect(restored.slice(0, 3)).toEqual([expect.stringContaining("Alpha"), expect.stringContaining("Beta"), expect.stringContaining("Gamma")]);

  // Section edge: Alt+ArrowDown on the last table is a no-op (tables
  // reorder among tables only, never into the Figures section below).
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("treeitem", { name: /Gamma XY/ })).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Alt+ArrowDown");
  const edged = (await treeNames(page)).filter((n) => /Data|XY|Figure/.test(n));
  expect(edged.slice(0, 3)).toEqual([expect.stringContaining("Alpha"), expect.stringContaining("Beta"), expect.stringContaining("Gamma")]);
  await expect(page.getByTestId("sidebar-announcer")).toContainText(/Alpha Data moved up/);
});

test("figure empty cell: Enter and Space open the cell menu (role=button contract)", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/a11y-deep7.html", { waitUntil: "commit" });
  const emptyCell = page.getByRole("button", { name: "Empty cell, row 1, column 2" });
  await expect(emptyCell).toBeVisible({ timeout: 120000 });

  await emptyCell.focus();
  await expect(emptyCell).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: /Add Blank Panel/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();

  await emptyCell.focus();
  await page.keyboard.press(" ");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toBeHidden();
});

test("table levels: disclosure aria-expanded, selected level aria-pressed, reorder buttons follow", async ({ page }) => {
  test.setTimeout(120000);
  await page.setViewportSize({ width: 1400, height: 900 });
  await page.goto("/tests/ui/a11y-deep7.html", { waitUntil: "commit" });
  await expect(page.getByRole("button", { name: "Empty cell, row 1, column 2" })).toBeVisible({ timeout: 120000 });
  await page.getByRole("button", { name: "Show Table" }).click();

  // Variable Types section (inspector): Group auto-detects categorical.
  const showLevels = page.getByRole("button", { name: /Show levels \(2\)/ });
  await expect(showLevels).toBeVisible({ timeout: 120000 });
  await expect(showLevels).toHaveAttribute("aria-expanded", "false");
  await showLevels.press("Enter");
  await expect(page.getByRole("button", { name: /Hide levels/ })).toHaveAttribute("aria-expanded", "true");

  const ctrl = page.getByRole("button", { name: /Ctrl · 2/ });
  await expect(ctrl).toHaveAttribute("aria-pressed", "false");
  // Keyboard-only path: Tab from the sort row's Apply button lands on the
  // level button (document order: Apply, then each level). The level
  // button renders zero-width inside the narrow inspector (its rename
  // input + button crowd the flex row: probed w=0, h=14 at 1400px) — a
  // pre-existing layout squeeze pinned as a minor in the lane report;
  // focus + activation are what this pin asserts.
  await page.getByRole("button", { name: "Apply", exact: true }).focus();
  await page.keyboard.press("Tab");
  await expect(ctrl).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(ctrl).toHaveAttribute("aria-pressed", "true");
  const drug = page.getByRole("button", { name: /Drug · 2/ });
  await expect(drug).toHaveAttribute("aria-pressed", "false");
  // The keyboard reorder row appears for the selection: Down enabled.
  await expect(page.getByRole("button", { name: "Down", exact: true })).toBeEnabled();
});
