import { expect, test } from "./fixtures";

// Plane31 lane B (simulated/local headless leg, mocked Tauri bridge): the
// seq944 fixture mounts the real TableView. A bad-ref formula typed into
// the grid must fail loudly IN THE CELL (#REF!, with the provenance title
// naming the formula and its bad dependency) — never silently as the 0 a
// blank cell reads as. Fixing it to a text operand shows #VALUE! the same
// way; fixing it to a real formula recomputes, and an edit to its source
// cell flows through to the dataset a graph plots.
test("plane31: bad-ref and text-operand formulas fail loudly in-cell; a fixed formula tracks its source", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/seq944-formulas.html", { waitUntil: "commit" });

  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });

  const cell = (rowindex: number, colindex: number) =>
    page.locator(`[role="gridcell"][aria-rowindex="${rowindex}"][aria-colindex="${colindex}"]`);
  await expect(cell(1, 3)).toHaveText("30", { timeout: 30000 });

  const editorShows = (value: string) =>
    expect
      .poll(
        () => page.evaluate((val) => Array.from(document.querySelectorAll("input")).some((i) => i.value === val), value),
        { timeout: 30000 },
      )
      .toBe(true);

  const retypeCell = async (shown: string, next: string) => {
    await cell(1, 3).dblclick();
    await editorShows(shown);
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type(next);
    await page.keyboard.press("Enter");
  };

  // Type a bad-ref formula into Y1 (column Z does not exist in this table).
  const input = page.locator("input[aria-activedescendant]");
  await input.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.type("=Z1+1");
  await page.keyboard.press("Enter");

  // Loud in the cell, with provenance — and no silent 1 (=blank-as-0 + 1).
  await expect(cell(1, 3)).toHaveText("#REF!", { timeout: 30000 });
  await expect(cell(1, 3)).toHaveAttribute("title", "Formula: =Z1+1 (depends on Z1)");

  // Text operand (A1 is the Title cell "r1") is #VALUE!, equally loud.
  await retypeCell("=Z1+1", "=A1+1");
  await expect(cell(1, 3)).toHaveText("#VALUE!", { timeout: 30000 });
  await expect(cell(1, 3)).toHaveAttribute("title", "Formula: =A1+1 (depends on A1)");

  // A real formula computes, keeps its provenance, and the dataset a graph
  // plots follows it.
  await retypeCell("=A1+1", "=B1*2");
  await expect(cell(1, 3)).toHaveText("6", { timeout: 30000 });
  await expect(cell(1, 3)).toHaveAttribute("title", "Formula: =B1*2 (depends on B1)");
  await expect(page.getByTestId("seq944-dataset")).toContainText('"Y1",[6,40]', { timeout: 30000 });

  // Edit the source cell X1 (3 -> 5) by double-clicking, as a user would:
  // the formula column and the plotted dataset follow through the funnel.
  await cell(1, 2).dblclick();
  await editorShows("3");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Backspace");
  await page.keyboard.type("5");
  await page.keyboard.press("Enter");
  await expect(cell(1, 3)).toHaveText("10", { timeout: 30000 });
  await expect(page.getByTestId("seq944-dataset")).toContainText('"Y1",[10,40]', { timeout: 30000 });
});
