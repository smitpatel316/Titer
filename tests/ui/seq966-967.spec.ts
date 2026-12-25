import { expect, test } from "./fixtures";

// Seq 966/967 (Helix 1.1.8 clean-room, Plane spec only): Excel-style
// table keyboard (Return-after-Tab, Home/End, Tab through column names)
// and drag Shift-constrain / Escape-cancel for drawing, text and figure
// panel objects. Pin-first: on the base, Return-after-Tab lands under
// the last edited column, Home/End do nothing, header Tab commits
// without opening the neighbour, and Escape mid-drag does not stop the
// drop/commit on pointer-up.

const loadTable = async (page: import("@playwright/test").Page, view: string) => {
  test.setTimeout(300000);
  await page.goto(`/tests/ui/seq966-967.html?view=${view}`, { waitUntil: "commit" });
  const grid = page.getByRole("grid");
  await expect(grid).toBeVisible({ timeout: 180000 });
  const input = page.locator("input[aria-activedescendant], input[data-grid-idle]");
  await input.first().focus();
  return { grid, input: input.first() };
};

const activeCell = async (page: import("@playwright/test").Page) =>
  page.locator("input[aria-activedescendant]").first().getAttribute("aria-activedescendant");

test("966 Return after a Tab run returns under the first edited cell (XY)", async ({ page }) => {
  const { input } = await loadTable(page, "xy");
  await expect(input).toHaveAttribute("aria-label", "X, row 1, 1");

  await page.keyboard.type("5");
  await page.keyboard.press("Tab");
  await page.keyboard.type("50");
  await page.keyboard.press("Tab");
  await page.keyboard.type("500");
  await page.keyboard.press("Enter");

  // Under X (the run's first column), one row down — not under Y2.
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-1");
  await expect(input).toHaveAttribute("aria-label", "X, row 2, 2");
  const cell = (r: number, c: number) => page.locator(`[role="gridcell"][aria-rowindex="${r}"][aria-colindex="${c}"]`);
  await expect(cell(1, 2)).toHaveText("5");
  await expect(cell(1, 3)).toHaveText("50");
  await expect(cell(1, 4)).toHaveText("500");

  // A plain Enter with no Tab run still moves straight down.
  await page.keyboard.press("Enter");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-2-1");
});

test("sweep170 a refused Tab commit mid-run keeps the run: fix, Tab, Return lands under X", async ({ page }) => {
  const { input } = await loadTable(page, "integer");
  await page.keyboard.type("5");
  await page.keyboard.press("Tab"); // run starts at X, lands on integer-only Y1
  await page.keyboard.type("1.5");
  await page.keyboard.press("Tab"); // refused: editor stays open on Y1
  // The editor is its own textbox (the idle grid input carries
  // aria-activedescendant), so pin the open editor by role + value.
  const editor = page.getByRole("textbox", { name: /Y1, row 1/ });
  await expect(editor).toHaveValue("1.5");

  // Fix the value and Tab again: the run continues from X (the refused
  // Tab must not have extended or restarted it), so Return after Y2
  // still lands under X, one row down — not under Y1.
  await editor.fill("15");
  await page.keyboard.press("Tab");
  await page.keyboard.type("500");
  await page.keyboard.press("Enter");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-1");
  const cell = (r: number, c: number) => page.locator(`[role="gridcell"][aria-rowindex="${r}"][aria-colindex="${c}"]`);
  await expect(cell(1, 2)).toHaveText("5");
  await expect(cell(1, 3)).toHaveText("15");
  await expect(cell(1, 4)).toHaveText("500");
});

test("966 Return after a Tab run on a grouped table; Home/End row and table ends", async ({ page }) => {
  await loadTable(page, "grouped");
  await page.keyboard.type("21");
  await page.keyboard.press("Tab");
  await page.keyboard.type("22");
  await page.keyboard.press("Enter");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-1");

  // End: last stored column of the row. Home: first column.
  await page.keyboard.press("End");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-4");
  await page.keyboard.press("Home");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-0");
  // Cmd/Ctrl+End: table end (last stored row + column); +Home: origin.
  await page.keyboard.press("Control+End");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-2-4");
  await page.keyboard.press("Control+Home");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-0-0");
  // Shift+End extends the selection to the row end (announced extent).
  await page.keyboard.press("Shift+End");
  await expect(page.locator("input[aria-activedescendant]").first()).toHaveAttribute("aria-label", /5 cells selected/);
});

test("966 Home/End on XY; editing keeps Home/End for the text cursor", async ({ page }) => {
  const { input } = await loadTable(page, "xy");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("End");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-3");
  await page.keyboard.press("Home");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-1-0");
  await page.keyboard.press("Meta+End");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-3-3");
  await page.keyboard.press("Meta+Home");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-0-0");

  // While editing, Home must not jump the cell selection away.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("F2");
  await page.keyboard.press("Home");
  await page.keyboard.press("Escape");
  await expect.poll(() => activeCell(page)).toBe("grid-cell-table-0-1");
  await expect(input).toBeFocused();
});

test("966 Tab through column names commits and opens the neighbour (XY + grouped)", async ({ page }) => {
  await loadTable(page, "xy");
  await page.keyboard.press("Shift+F2"); // rename X
  const editor = page.locator("textarea");
  await expect(editor).toHaveValue("X");
  await expect(editor).toBeFocused();
  await page.keyboard.type("Time"); // replaces the selected name
  await page.keyboard.press("Tab");
  await expect(editor).toHaveValue("Y1");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(editor).toHaveValue("Time");
  await page.keyboard.press("Tab");
  await expect(editor).toHaveValue("Y1");
  await page.keyboard.press("Tab");
  await expect(editor).toHaveValue("Y2");
  // Past the last stored column Tab just commits and returns to the grid.
  await page.keyboard.press("Tab");
  await expect(editor).toHaveCount(0);
  await expect(page.locator("input[data-grid-idle]").first()).toBeFocused();

  await loadTable(page, "grouped");
  await page.keyboard.press("Shift+F2"); // rename the Drug group
  const groupEditor = page.locator("textarea");
  await expect(groupEditor).toHaveValue("Drug");
  await page.keyboard.press("Tab");
  await expect(groupEditor).toHaveValue("Placebo");
  await page.keyboard.press("Shift+Tab");
  await expect(groupEditor).toHaveValue("Drug");
  await page.keyboard.press("Escape");
  await expect(groupEditor).toHaveCount(0);
});

test("966 frozen table stays inert: no edit, no header rename, values unchanged", async ({ page }) => {
  const { input } = await loadTable(page, "frozen");
  await expect(page.getByText(/Frozen — this table can't be edited/)).toBeVisible();
  const depth = await page.getByTestId("undo-depth").textContent();
  await page.keyboard.type("9");
  await page.keyboard.press("Tab");
  await page.keyboard.type("9");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+F2");
  await expect(page.locator("textarea")).toHaveCount(0);
  const cell = page.locator('[role="gridcell"][aria-rowindex="1"][aria-colindex="2"]');
  await expect(cell).toHaveText("1");
  await expect(page.getByTestId("undo-depth")).toHaveText(depth ?? "");
  await expect(input).toBeFocused();
});

test("967 Escape mid-drag cancels a drawing/text move: position + undo unchanged; normal drag still commits", async ({
  page,
}) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/seq966-967.html?view=graph", { waitUntil: "commit" });
  const text = page.getByRole("button", { name: "text object" });
  await expect(text).toBeVisible({ timeout: 180000 });
  await text.click();
  const xInput = page.getByLabel("X (px)");
  await expect(xInput).toHaveValue("40");
  const depth = await page.getByTestId("undo-depth").textContent();

  const box = await text.boundingBox();
  expect(box).toBeTruthy();
  await page.mouse.move(box!.x + 20, box!.y + 10);
  await page.mouse.down();
  await page.mouse.move(box!.x + 120, box!.y + 70, { steps: 8 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(xInput).toHaveValue("40");
  await expect(page.getByTestId("undo-depth")).toHaveText(depth ?? "");

  // A normal drag afterwards still moves and commits (one undo step).
  const box2 = await text.boundingBox();
  await page.mouse.move(box2!.x + 20, box2!.y + 10);
  await page.mouse.down();
  await page.mouse.move(box2!.x + 80, box2!.y + 10, { steps: 8 });
  await page.mouse.up();
  await expect(xInput).not.toHaveValue("40");
});

test("967 Shift constrains a drawing drag to the dominant axis", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 800 });
  await page.goto("/tests/ui/seq966-967.html?view=graph", { waitUntil: "commit" });
  const text = page.getByRole("button", { name: "text object" });
  await expect(text).toBeVisible({ timeout: 180000 });
  await text.click();
  const xInput = page.getByLabel("X (px)");
  const yInput = page.getByLabel("Y (px)");
  await expect(xInput).toHaveValue("40");
  await expect(yInput).toHaveValue("40");

  const box = await text.boundingBox();
  await page.mouse.move(box!.x + 20, box!.y + 10);
  await page.mouse.down();
  await page.keyboard.down("Shift");
  await page.mouse.move(box!.x + 140, box!.y + 50, { steps: 8 }); // mostly horizontal
  await page.keyboard.up("Shift");
  await page.mouse.up();
  await expect(yInput).toHaveValue("40");
  await expect(xInput).not.toHaveValue("40");
});

test("967 figure panel: Shift constrains the drop axis, Escape cancels the drop", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 1500 });
  await page.goto("/tests/ui/seq966-967.html?view=figure", { waitUntil: "commit" });
  const panel = page.getByRole("button", { name: "Panel A" });
  await expect(panel).toBeVisible({ timeout: 180000 });
  const depth = await page.getByTestId("undo-depth").textContent();
  await panel.scrollIntoViewIfNeeded();

  const panelBox = await panel.boundingBox();
  const diag = await page.getByRole("button", { name: "Empty cell, row 2, column 2" }).boundingBox();
  expect(panelBox && diag).toBeTruthy();
  const start = { x: panelBox!.x + 36, y: panelBox!.y + 36 };
  const target = { x: diag!.x + diag!.width / 2, y: diag!.y + diag!.height / 2 };

  // Escape mid-drag: no drop, panel stays at row 0 col 0, no undo step.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(panel).toHaveAttribute("data-drop-row", "0");
  await expect(panel).toHaveAttribute("data-drop-col", "0");
  await expect(page.getByTestId("undo-depth")).toHaveText(depth ?? "");

  // Shift held on a diagonal drag: dominant axis wins. Make the drag
  // mostly horizontal by aiming at the diagonal cell's left edge area
  // from the panel centre — the constrained point stays in row 0.
  const box2 = await panel.boundingBox();
  const start2 = { x: box2!.x + 36, y: box2!.y + 36 };
  await page.mouse.move(start2.x, start2.y);
  await page.mouse.down();
  await page.keyboard.down("Shift");
  await page.mouse.move(target.x, start2.y + (target.y - start2.y) * 0.6, { steps: 10 });
  await page.keyboard.up("Shift");
  await page.mouse.up();
  // The moved panel relabels in reading order (the blank left behind
  // takes A), so the graph panel is now Panel B — in row 0, column 1:
  // the constrained axis kept it out of the diagonal cell.
  const moved = page.getByRole("button", { name: "Panel B" });
  await expect(moved).toHaveAttribute("data-drop-row", "0");
  await expect(moved).toHaveAttribute("data-drop-col", "1");
});

test("sweep170 figure panel: Escape before the drag threshold cancels the pending drag", async ({ page }) => {
  test.setTimeout(300000);
  await page.setViewportSize({ width: 1200, height: 1500 });
  await page.goto("/tests/ui/seq966-967.html?view=figure", { waitUntil: "commit" });
  const panel = page.getByRole("button", { name: "Panel A" });
  await expect(panel).toBeVisible({ timeout: 180000 });
  const depth = await page.getByTestId("undo-depth").textContent();
  await panel.scrollIntoViewIfNeeded();

  const panelBox = await panel.boundingBox();
  const diag = await page.getByRole("button", { name: "Empty cell, row 2, column 2" }).boundingBox();
  expect(panelBox && diag).toBeTruthy();
  const start = { x: panelBox!.x + 36, y: panelBox!.y + 36 };
  const target = { x: diag!.x + diag!.width / 2, y: diag!.y + diag!.height / 2 };

  // Press, move less than the 4px threshold, Escape, then drag to the
  // diagonal cell and release: the pending drag was cancelled, so no
  // drop happens and no undo step is recorded.
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 2, start.y + 1);
  await page.keyboard.press("Escape");
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
  await expect(panel).toHaveAttribute("data-drop-row", "0");
  await expect(panel).toHaveAttribute("data-drop-col", "0");
  await expect(page.getByTestId("undo-depth")).toHaveText(depth ?? "");

  // A normal drag afterwards still drops (cleanup left nothing wedged).
  const box2 = await panel.boundingBox();
  await page.mouse.move(box2!.x + 36, box2!.y + 36);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
  const moved = page.getByRole("button", { name: "Panel B" });
  await expect(moved).toHaveAttribute("data-drop-row", "1");
  await expect(moved).toHaveAttribute("data-drop-col", "1");
});
