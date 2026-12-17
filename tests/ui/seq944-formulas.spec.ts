import { expect, test } from "./fixtures";

// Seq 944 (phase 1): an A1 formula typed into a grid cell becomes a live
// formula cell — its value materializes like a typed value (so the dataset
// a graph plots follows it), its provenance rides on the cell's title, and
// editing a source cell recomputes it through the store funnel. The
// fixture mounts the real TableView (mocked Tauri bridge, headless); every
// step below is the public grid path a user takes (focus, keys, double-click).
test("seq944: A1 formula column updates from its source cell, with provenance on the cell", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/seq944-formulas.html", { waitUntil: "commit" });

  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });

  // A=Title, B=X, C=Y1; row 1 is the first data row. X1=3, Y1 starts at 30.
  const cell = (rowindex: number, colindex: number) =>
    page.locator(`[role="gridcell"][aria-rowindex="${rowindex}"][aria-colindex="${colindex}"]`);
  await expect(cell(1, 3)).toHaveText("30", { timeout: 30000 });
  await expect(page.getByTestId("seq944-dataset")).toContainText('"Y1",[30,40]');

  // Type the formula into Y1's first cell through the grid's own keyboard
  // path: focus the grid input, step right to Y1, type, Enter.
  const input = page.locator("input[aria-activedescendant]");
  await input.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("=B1*2");
  await page.keyboard.press("Enter");

  // The cell now holds the computed value, its title carries the provenance
  // (formula + dependencies, the cell twin of the calculated-header title),
  // and the dataset a graph plots follows.
  await expect(cell(1, 3)).toHaveText("6", { timeout: 30000 });
  await expect(cell(1, 3)).toHaveAttribute("title", "Formula: =B1*2 (depends on B1)");
  await expect(page.getByTestId("seq944-dataset")).toContainText('"Y1",[6,40]');

  // Edit the source cell X1 (3 → 5) by double-clicking it, as a user would:
  // the formula column recomputes through the store funnel.
  const editorShows = (value: string) =>
    expect
      .poll(
        () =>
          page.evaluate((val) => Array.from(document.querySelectorAll("input")).some((i) => i.value === val), value),
        { timeout: 30000 },
      )
      .toBe(true);
  await cell(1, 2).dblclick();
  await editorShows("3");
  // Clear the cell from the keyboard: step the caret right (native caret
  // motion while editing — End would be grid navigation), then Backspace.
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("5");
  await page.keyboard.press("Enter");
  await expect(cell(1, 3)).toHaveText("10", { timeout: 30000 });
  await expect(page.getByTestId("seq944-dataset")).toContainText('"Y1",[10,40]');

  // Re-editing the formula cell shows its formula, not the computed value
  // (typing over the value would throw the formula away); Escape cancels.
  await cell(1, 3).dblclick();
  await editorShows("=B1*2");
  await page.keyboard.press("Escape");
  await expect(cell(1, 3)).toHaveText("10", { timeout: 30000 });
});
