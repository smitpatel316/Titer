import { expect, test } from "@playwright/test";

// #604: the shared virtualized grid must expose itself to screen readers
// (grid role, counts, headers, cells with positions, active cell) and
// keep the active cell — and the keyboard editing on it — working across
// virtualization boundaries. The fixture mounts the real TableView with
// an XY table of 200 stored rows; the 600 px viewport shows ~23 rows
// (plus 8 rows of overscan either side), so PageDowns / forty ArrowDowns
// leave the first rendered window behind.
test("Grid exposes its structure to screen readers and keeps the active cell across virtualization boundaries", async ({
  page,
}) => {
  // Cold Vite transform of the table module graph is slow on a shared
  // box: don't burn the budget on the load event, poll for the grid.
  test.setTimeout(300000);
  await page.goto("/tests/ui/grid-a11y.html", { waitUntil: "commit" });

  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });
  // The counts cover the whole grid, not just the rendered window: 200
  // stored rows plus the 1000 empty trailing rows the grid offers, and
  // 3 stored columns plus the 20 fresh ones — a screen reader learns
  // they exist even though only the window is in the DOM.
  await expect(grid).toHaveAttribute("aria-rowcount", "1200");
  await expect(grid).toHaveAttribute("aria-colcount", "23");

  // Column headers with their positions, and row numbers as row headers.
  // (exact names: "Y1" would otherwise also match Y10–Y15, "Row 1" Row 10–19.)
  await expect(page.getByRole("columnheader", { name: "Title", exact: true })).toHaveAttribute("aria-colindex", "1");
  await expect(page.getByRole("columnheader", { name: "X", exact: true })).toHaveAttribute("aria-colindex", "2");
  await expect(page.getByRole("columnheader", { name: "Y1", exact: true })).toHaveAttribute("aria-colindex", "3");
  // Seq 687: the rowindex lives on the main-pane row alone — the gutter
  // rowheader keeps its "Row N" name but claims no rowindex, and sits
  // inside its own role=row. So no rowheader claims an index at all, and
  // each rendered row has exactly one row-level claimant of its index.
  // (Gridcells legitimately repeat a row's index once per column, #604,
  // so they are excluded from this count.)
  await expect(page.getByRole("rowheader", { name: "Row 1", exact: true })).toBeVisible();
  await expect(page.locator('[role="rowheader"][aria-rowindex]')).toHaveCount(0);
  const rowIndexClaims = await grid.evaluate((gridEl) => {
    const counts = new Map<string, number>();
    for (const el of gridEl.querySelectorAll('[role="row"][aria-rowindex], [role="rowheader"][aria-rowindex]')) {
      const v = el.getAttribute("aria-rowindex")!;
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return [...counts.values()].filter((n) => n !== 1).length;
  });
  expect(rowIndexClaims).toBe(0);

  // The first row's cells, with positions and values.
  const cell = (rowindex: number, colindex: number) =>
    page.locator(`[role="gridcell"][aria-rowindex="${rowindex}"][aria-colindex="${colindex}"]`);
  await expect(cell(1, 1)).toHaveText("");
  await expect(cell(1, 2)).toHaveText("1");
  await expect(cell(1, 3)).toHaveText("10");

  // The input that holds the keyboard focus: its label names the active
  // cell (column, row, value) and aria-activedescendant points at it.
  const input = page.locator("input[aria-activedescendant]");
  const activeId = await input.getAttribute("aria-activedescendant");
  expect(activeId).toBe("grid-cell-table-0-1");
  await expect(page.locator(`#${activeId}`)).toHaveAttribute("aria-rowindex", "1");
  await expect(input).toHaveAttribute("aria-label", "X, row 1, 1");

  // PageDown until the active cell leaves the first rendered window —
  // overscan included — then the activedescendant target must be a
  // rendered gridcell in the new window, with the rowindex the move
  // landed on. (No click first: the idle input sits over the active
  // cell and would intercept it; focus it directly instead.)
  const maxRenderedRow = () =>
    page.evaluate(() =>
      Math.max(
        ...Array.from(document.querySelectorAll('[role="gridcell"]'), (el) => Number(el.getAttribute("aria-rowindex"))),
      ),
    );
  await input.focus();
  const firstWindowMax = await maxRenderedRow();
  let pageDownRow = 1;
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press("PageDown");
    const id = await input.getAttribute("aria-activedescendant");
    pageDownRow = Number(await page.locator(`#${id}`).getAttribute("aria-rowindex"));
    if (pageDownRow > firstWindowMax) break;
  }
  expect(pageDownRow).toBeGreaterThan(firstWindowMax);
  const pageDownCell = page.locator(`#grid-cell-table-${pageDownRow - 1}-1`);
  await expect(pageDownCell).toHaveAttribute("aria-colindex", "2");
  await expect(pageDownCell).toHaveText(String(pageDownRow));
  await expect(pageDownCell).toHaveAttribute("aria-selected", "true");
  await expect(input).toHaveAttribute("aria-label", `X, row ${pageDownRow}, ${pageDownRow}`);

  // Forty ArrowDowns from there: same guarantee, one row at a time.
  const secondWindowMax = await maxRenderedRow();
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
  const arrowId = await input.getAttribute("aria-activedescendant");
  const arrowCell = page.locator(`#${arrowId}`);
  const arrowRow = Number(await arrowCell.getAttribute("aria-rowindex"));
  expect(arrowRow).toBe(pageDownRow + 40);
  expect(arrowRow).toBeGreaterThan(secondWindowMax);
  await expect(arrowCell).toHaveText(String(arrowRow));

  // Keyboard editing across the boundary: type into the active cell,
  // Enter saves and moves down one; the typed value is in the cell.
  await page.keyboard.type("42");
  await page.keyboard.press("Enter");
  await expect(cell(arrowRow, 2)).toHaveText("42");
  const afterEditId = await input.getAttribute("aria-activedescendant");
  expect(afterEditId).toBe(`grid-cell-table-${arrowRow}-1`);
  await expect(input).toHaveAttribute("aria-label", `X, row ${arrowRow + 1}, ${arrowRow + 1}`);
});

// Seq 687: with the Title column frozen, each data row used to get three
// elements claiming its aria-rowindex (gutter rowheader + frozen-pane row
// + main-pane row), and the gutter rowheaders sat outside any role=row.
// The restructure gives the index to the main pane's row alone: the
// frozen pane's row wrapper keeps role=row but claims no index, and each
// gutter rowheader sits inside its own role=row with no index (its "Row
// N" name still announces the number). Headless screen-reader
// verification is not available here, so this DOM audit is the strongest
// available proxy: exactly one row-level claimant per rendered row, no
// rowheader outside a role=row, and no rowheader claiming an index.
test("Frozen Title pane claims each row's aria-rowindex exactly once", async ({ page }) => {
  test.setTimeout(300000);
  await page.goto("/tests/ui/grid-a11y-frozen.html", { waitUntil: "commit" });

  const grid = page.getByRole("grid", { name: "Data table: Data 1" });
  await expect(grid).toBeVisible({ timeout: 180000 });
  await expect(grid).toHaveAttribute("aria-rowcount", "1200");
  await expect(grid).toHaveAttribute("aria-colcount", "23");

  // The frozen pane really rendered: the Title column's cells sit in row
  // wrappers that carry no rowindex of their own — and the Title cell of
  // row 1 still carries its own gridcell position.
  await expect(
    page.locator('[role="row"]:not([aria-rowindex]) [role="gridcell"][aria-colindex="1"]').first(),
  ).toBeVisible();
  await expect(page.locator('[role="gridcell"][aria-rowindex="1"][aria-colindex="1"]')).toHaveCount(1);

  const report = await grid.evaluate((gridEl) => {
    // Row-level claimants only: gridcells legitimately repeat a row's
    // index once per column (#604), so they are not counted here.
    const claimants = Array.from(
      gridEl.querySelectorAll('[role="row"][aria-rowindex], [role="rowheader"][aria-rowindex]'),
    );
    const byIndex = new Map<string, number>();
    for (const el of claimants) {
      const v = el.getAttribute("aria-rowindex")!;
      byIndex.set(v, (byIndex.get(v) ?? 0) + 1);
    }
    const duplicates = [...byIndex.entries()].filter(([, n]) => n !== 1).map(([v]) => v);
    const rowheaders = Array.from(gridEl.querySelectorAll('[role="rowheader"]'));
    const orphanRowheaders = rowheaders.filter((el) => !el.closest('[role="row"]')).length;
    const indexedRowheaders = rowheaders.filter((el) => el.hasAttribute("aria-rowindex")).length;
    const ownedRows = gridEl.querySelectorAll('[role="row"][aria-rowindex]').length;
    const frozenRows = gridEl.querySelectorAll(
      '[role="row"]:not([aria-rowindex]) [role="gridcell"][aria-colindex="1"]',
    ).length;
    return {
      duplicates,
      orphanRowheaders,
      indexedRowheaders,
      ownedRows,
      frozenRows,
      rowheaderCount: rowheaders.length,
    };
  });
  // (a) each rendered row's index is claimed exactly once, at row level.
  expect(report.duplicates).toEqual([]);
  // (b) no rowheader sits outside a role=row, and none claims an index.
  expect(report.orphanRowheaders).toBe(0);
  expect(report.indexedRowheaders).toBe(0);
  // One owning row per rendered data row; the frozen pane renders the
  // same rows without an index, and there is one rowheader per row.
  expect(report.ownedRows).toBeGreaterThan(0);
  expect(report.frozenRows).toBe(report.ownedRows);
  expect(report.rowheaderCount).toBe(report.ownedRows);
});
