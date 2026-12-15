import { expect, test } from "./fixtures";

// Lane L1 (a11y/data-grid-keyboard): keyboard-only and screen-reader
// barriers in the shared data grid, driven on the real TableView fixture
// (tests/ui/grid-a11y-fixture.tsx, an XY table of 200 rows).
//
// The fixture runs in a plain browser, where the Tauri native menus do
// not exist, so menu-only commands (Exclude / Include CmdOrCtrl+E,
// Find CmdOrCtrl+F, Paste Special…) are fired through the same
// `titer:edit` CustomEvent the native menu actions dispatch
// (src/app-menu.ts edit()). Everything else is driven with real key
// presses from the grid input, which holds the grid's keyboard focus.
//
// Written pin-first on the unmodified base: the excluded-cell,
// selection-extent, Find-bar and Paste-Special tests FAIL there
// (demonstrating each barrier); the FINDING test pins the headers'
// tabIndex=-1 state (no Tab/F2 path to header rename) as suite-green
// documentation until a keyboard gesture for it is decided — see that
// test for the Menu-key context-menu path this fixture cannot drive;
// the Esc-cancel test is a regression guard.

const loadGrid = async (page: import("@playwright/test").Page) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/grid-a11y.html", { waitUntil: "commit" });
  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });
  const input = page.locator("input[aria-activedescendant], input[data-grid-idle]");
  await input.first().focus();
  return { grid, input };
};

const editCommand = (page: import("@playwright/test").Page, cmd: string) =>
  page.evaluate((c) => window.dispatchEvent(new CustomEvent("titer:edit", { detail: c })), cmd);

test("Excluded cells announce their exclusion, not just their colour", async ({ page }) => {
  const { input } = await loadGrid(page);
  const cell = (rowindex: number, colindex: number) =>
    page.locator(`[role="gridcell"][aria-rowindex="${rowindex}"][aria-colindex="${colindex}"]`);

  await expect(input).toHaveAttribute("aria-label", "X, row 1, 1");

  // Edit ▸ Exclude / Include (CmdOrCtrl+E) on the active cell.
  await editCommand(page, "exclude");

  // The active-cell label the screen reader follows must say the cell
  // is excluded; colour and the CSS "*" suffix alone do not reach it.
  await expect(input).toHaveAttribute("aria-label", /excluded/);
  // Browsing the cell itself (gridcell name) must say so too.
  await expect(cell(1, 2)).toHaveAttribute("aria-label", /excluded/);
  await expect(cell(1, 2)).toHaveText("1");

  // Moving away and back keeps the announcement.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await expect(input).toHaveAttribute("aria-label", /excluded/);

  // Toggling back clears it.
  await editCommand(page, "exclude");
  await expect(input).toHaveAttribute("aria-label", "X, row 1, 1");
  expect(await cell(1, 2).getAttribute("aria-label")).toBeNull();
});

test("Selection extent is announced to screen readers, not only the anchor cell", async ({ page }) => {
  const { input } = await loadGrid(page);

  // Shift+ArrowDown x2 selects rows 1-3 in column X.
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await expect(input).toHaveAttribute("aria-label", /3 cells selected/);

  // Shift+ArrowRight widens to X and Y1: 3 rows x 2 columns.
  await page.keyboard.press("Shift+ArrowRight");
  await expect(input).toHaveAttribute("aria-label", /6 cells selected/);

  // Esc collapses the selection back to the active cell (existing
  // behaviour), and the single-cell label returns unchanged.
  await page.keyboard.press("Escape");
  await expect(input).toHaveAttribute("aria-label", "X, row 1, 1");
});

test("Find bar has an accessible name, announces its match count, and Esc returns focus to the grid", async ({
  page,
}) => {
  const { input } = await loadGrid(page);

  // Edit ▸ Find (CmdOrCtrl+F).
  await editCommand(page, "find");

  // The search box must have a real accessible name (the placeholder
  // alone is not one), and the "N of M" count must be a live region so
  // a screen reader hears it change while typing.
  const findBox = page.getByLabel("Find in table", { exact: true });
  await expect(findBox).toBeVisible();
  await expect(findBox).toBeFocused();
  await findBox.fill("20");
  const status = page.getByRole("status").filter({ hasText: /of|No results/ });
  await expect(status).toContainText(/of/);

  // Esc closes the bar and returns focus to the grid input.
  await page.keyboard.press("Escape");
  await expect(findBox).toBeHidden();
  await expect(input).toBeFocused();
});

test("Paste Special is a dialog: focus moves in, Tab reaches its controls, Esc and confirm return focus", async ({
  page,
}) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const { input } = await loadGrid(page);

  await page.evaluate(async () => {
    await navigator.clipboard.writeText("99");
  });
  // Edit ▸ Paste Special…
  await editCommand(page, "paste-special");

  const dialog = page.getByRole("dialog", { name: /paste special/i });
  await expect(dialog).toBeVisible();

  // Focus must move into the dialog (on the base it stays on the grid
  // input, where Tab only moves the cell selection — the dialog's
  // controls are then unreachable by keyboard).
  const focusInside = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      return el !== null && el.closest('[role="dialog"]') !== null;
    });
  await expect.poll(focusInside).toBe(true);

  // Tab from the Values radio lands on the Paste button (the next
  // control in DOM order). The dialog is not modal — past the last
  // control Tab leaves it for the app chrome — so no trap is asserted;
  // what matters is every control is reachable in order.
  await page.keyboard.press("Tab");
  expect(await focusInside()).toBe(true);
  await expect(page.getByRole("button", { name: "Paste", exact: true })).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(input).toBeFocused();

  // Confirming by keyboard pastes and returns focus to the grid too.
  await page.evaluate(async () => {
    await navigator.clipboard.writeText("99");
  });
  await editCommand(page, "paste-special");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(page.locator('[role="gridcell"][aria-rowindex="1"][aria-colindex="2"]')).toHaveText("99");
  await expect(input).toBeFocused();
});

// FINDING (pinned, suite-green): the grid's own Tab/F2 paths never
// reach header rename. Headers render with tabIndex={-1} and rename
// on double-click or via the right-click grid menu
// (src/views/tables/grid.tsx headerCell onDoubleClick/onContextMenu;
// src/views/tables/grid-menu.ts "Rename Column"). Tab from the grid
// input moves the cell selection instead of landing on a header, and
// F2 edits the active cell (clicking a header only focuses the grid
// input and selects its column — still no rename editor).
//
// Scope note (re-driven in review): the Menu key is one keyboard path
// this fixture cannot drive. A Menu-key contextmenu event on the grid
// input bubbles to the pane's onContextMenu, which opens the cell
// menu — and that menu includes "Rename Column" (grid-menu.ts, cell
// zone). But the menu itself is the native popup (src/native.ts
// popupMenu returns immediately when not native, as in this browser
// fixture), and Shift+F10 dispatched no contextmenu in Chromium here,
// so whether Menu-key rename works in the shipped app is per
// platform/webview and cannot be pinned from this spec. The finding
// is therefore scoped to Tab/F2/header focus, not an absolute
// "no key sequence". A deliberate keyboard rename gesture still needs
// a product decision (e.g. F2 on a focused header), so this pins the
// current tabIndex state rather than asserting a fix.
test("FINDING pinned: column headers are not keyboard-focusable and Tab/F2 reach no header rename", async ({
  page,
}) => {
  const { grid, input } = await loadGrid(page);

  const headerTabIndexes = await grid.evaluate(() =>
    Array.from(document.querySelectorAll('[role="columnheader"]')).map((el) => el.getAttribute("tabindex")),
  );
  expect(headerTabIndexes.length).toBeGreaterThan(0);
  expect(new Set(headerTabIndexes)).toEqual(new Set(["-1"]));

  // Tab x3 from the grid input walks cells; focus never leaves the
  // grid input for a header, so Tab reaches no header rename.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(input).toBeFocused();
});

test("Esc cancels cell editing, keeps the old value, and keeps focus on the grid", async ({ page }) => {
  const { input } = await loadGrid(page);
  const cell = (rowindex: number, colindex: number) =>
    page.locator(`[role="gridcell"][aria-rowindex="${rowindex}"][aria-colindex="${colindex}"]`);

  await page.keyboard.press("ArrowDown"); // X, row 2 = 2
  await page.keyboard.press("F2");
  await page.keyboard.type("9");
  await page.keyboard.press("Escape");

  await expect(cell(2, 2)).toHaveText("2");
  await expect(input).toBeFocused();
  await expect(input).toHaveAttribute("aria-label", "X, row 2, 2");
});
