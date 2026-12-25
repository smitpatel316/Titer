import { expect, test } from "./fixtures";
import {
  buildColumnarTable,
  columnarCellText,
  columnarSummary,
  editColumnarCell,
} from "../../src/lib/columnar-table";

test("columnar Float64Array cache runs structurally-shared edits and Welford summary in browser", async () => {
  const prev = buildColumnarTable({
    columns: ["Title", "X", "Y"],
    rows: [
      ["1", "10", "20"],
      ["2", "30", "40"],
    ],
  });
  const next = editColumnarCell(prev, 0, 1, "50");
  expect(next.columns[2]).toBe(prev.columns[2]);
  expect(columnarCellText(prev, 0, 1)).toBe("10");
  expect(columnarCellText(next, 0, 1)).toBe("50");
  expect(columnarSummary(next, 1).mean).toBe(40);
});
