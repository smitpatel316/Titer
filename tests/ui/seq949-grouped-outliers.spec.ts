// Seq 949 (plane29 lane B): Identify outliers on a Grouped table, through
// the production MCP dispatch jobs on the mocked Tauri bridge
// (SIMULATED transport — no native/hosted desktop claim). Per-group
// (Low/High), never pooled across groups and never per replicate
// sub-column; excluding the flagged cell marks it (stored text intact),
// the re-run stops counting it, and undo restores it.
//
// Fixtures (hand math in tests/plane29/seq949-grouped-outliers.ts): Low is
// eleven 10s plus a 40 at row 4 / Low:Y1 (grid key "3,1"); High is twelve
// values near 100 with no outlier. The ROUT table varies Low near 10.
import { expect, test } from "./fixtures";
import { e2e } from "./headless-helpers";
import { openHeadlessNumeric } from "../plane27/headless-harness";

const COLUMNS = ["Title", "Low:Y1", "Low:Y2", "Low:Y3", "High:Y1", "High:Y2", "High:Y3"];
const GRUBBS_ROWS = [
  ["R1", "10", "10", "10", "98", "102", "100"],
  ["R2", "10", "10", "10", "99", "100", "98"],
  ["R3", "10", "10", "10", "100", "99", "102"],
  ["R4", "40", "10", "10", "101", "101", "100"],
];
const ROUT_ROWS = [
  ["R1", "9.8", "10.2", "9.9", "99", "101", "100"],
  ["R2", "10.1", "10.0", "9.7", "100", "99", "101"],
  ["R3", "10.3", "10.0", "9.9", "99", "100", "100"],
  ["R4", "40", "10.1", "10.0", "101", "100", "99"],
];

test.beforeEach(async ({ page }) => {
  await openHeadlessNumeric(page);
});

test("grouped outliers: per-group Grubbs/ROUT, exclude marks the cell, undo restores it (simulated bridge)", async ({
  page,
}) => {
  const seen = await e2e(
    page,
    async (app, fx: { COLUMNS: string[]; GRUBBS_ROWS: string[][]; ROUT_ROWS: string[][] }) => {
      const { COLUMNS, GRUBBS_ROWS, ROUT_ROWS } = fx;
      const runOutliers = async (tableId: string, params: Record<string, unknown>) => {
        const created = (await app.job("create-analysis", {
          table_id: tableId,
          analysis_type: "outliers",
          params,
        })) as { analysis_id: string };
        return app.job("run-analysis", { analysis_id: created.analysis_id });
      };
      const tableData = (tableId: string) => app.state().nodes[tableId].data;

      const created = (await app.job("create-table", {
        table_type: "grouped",
        name: "seq949-grubbs",
        columns: COLUMNS,
        rows: GRUBBS_ROWS,
      })) as { table_id: string };
      const grubbs = await runOutliers(created.table_id, { method: "grubbs", alpha: 0.05, iterate: true });

      const routCreated = (await app.job("create-table", {
        table_type: "grouped",
        name: "seq949-rout",
        columns: COLUMNS,
        rows: ROUT_ROWS,
      })) as { table_id: string };
      const rout = await runOutliers(routCreated.table_id, { q: 1 });

      // Exclude the flagged cell (row 4 = index 3, Low:Y1 = grid col 1).
      await app.job("write-table", {
        table_id: created.table_id,
        columns: COLUMNS,
        rows: GRUBBS_ROWS,
        excluded: ["3,1"],
      });
      const excludedRun = await runOutliers(created.table_id, { method: "grubbs", alpha: 0.05, iterate: true });
      const afterExclude = {
        excluded: tableData(created.table_id).excluded ?? null,
        cell: tableData(created.table_id).rows[3][1],
      };

      // Undo until the exclusion edit itself is undone (the analysis-node
      // creations in between are history steps too): the mark goes, the
      // value was never deleted, and the cell counts again.
      const undoLabels: unknown[] = [];
      for (let i = 0; i < 6; i++) {
        const u = (await app.job("undo", {})) as { undone?: unknown };
        undoLabels.push(u.undone ?? null);
        if (!((tableData(created.table_id).excluded ?? []) as string[]).includes("3,1")) break;
      }
      const restoredRun = await runOutliers(created.table_id, { method: "grubbs", alpha: 0.05, iterate: true });
      const afterUndo = {
        excluded: tableData(created.table_id).excluded ?? null,
        cell: tableData(created.table_id).rows[3][1],
      };
      return { grubbs, rout, excludedRun, afterExclude, restoredRun, afterUndo, undoLabels };
    },
    { COLUMNS, GRUBBS_ROWS, ROUT_ROWS },
  );

  const byGroup = (o: Record<string, unknown>) =>
    Object.fromEntries(((o.outlierGroups ?? []) as Array<Record<string, unknown>>).map((g) => [String(g.group), g]));
  const stat = (o: Record<string, unknown>, label: string) =>
    ((o.stats ?? []) as Array<{ label: string; value: number | null }>).find((s) => s.label === label)?.value;

  expect(seen.grubbs.error).toBeUndefined();
  expect(stat(seen.grubbs, "Groups analyzed")).toBe(2);
  expect(stat(seen.grubbs, "Outliers detected")).toBe(1);
  expect(byGroup(seen.grubbs)["Low"]?.outliers).toBe(1);
  expect(byGroup(seen.grubbs)["Low"]?.points).toBe(12);
  expect(byGroup(seen.grubbs)["High"]?.outliers).toBe(0);
  expect(String(seen.grubbs.notes)).toContain("Low row 4, Low:Y1 (value 40");

  expect(seen.rout.error).toBeUndefined();
  expect(stat(seen.rout, "Groups analyzed")).toBe(2);
  expect(stat(seen.rout, "Outliers detected")).toBe(1);
  expect(String(seen.rout.notes)).toContain("Low row 4, Low:Y1 (value 40)");

  // Excluded: marked, not deleted; the analysis no longer counts it.
  expect(seen.afterExclude.excluded).toEqual(["3,1"]);
  expect(seen.afterExclude.cell).toBe("40");
  expect(stat(seen.excludedRun, "Outliers detected")).toBe(0);
  expect(byGroup(seen.excludedRun)["Low"]?.points).toBe(11);

  // Undo: mark removed, stored text intact throughout, cell counts again.
  expect(seen.afterUndo.excluded ?? []).toEqual([]);
  expect(seen.afterUndo.cell).toBe("40");
  expect(stat(seen.restoredRun, "Outliers detected")).toBe(1);
});
