import { expect, test } from "./fixtures";
import { computeSpilloverFromControls } from "../../src/flow/comp-controls";
import { buildBatchGateSummaryTable } from "../../src/flow/batch-gate";

test("single-stain compensation solver and batch gate table run in browser runtime", async () => {
  const res = computeSpilloverFromControls(
    [
      {
        fluorochrome: "FITC",
        channels: {
          FITC: [100, 100, 10000, 10000],
          PE: [50, 50, 2030, 2030],
        },
        positiveMask: [false, false, true, true],
        negativeMask: [true, true, false, false],
      },
      {
        fluorochrome: "PE",
        channels: {
          FITC: [100, 100, 595, 595],
          PE: [50, 50, 10050, 10050],
        },
        positiveMask: [false, false, true, true],
        negativeMask: [true, true, false, false],
      },
    ],
    { fluorochromes: ["FITC", "PE"] },
  );
  expect("error" in res).toBe(false);
  if (!("error" in res)) {
    expect(Math.abs(res.spillover.matrix[0]![1]! - 0.2)).toBeLessThan(0.005);
    expect(Math.abs(res.spillover.matrix[1]![0]! - 0.05)).toBeLessThan(0.005);
  }
  const summary = buildBatchGateSummaryTable([
    { sampleName: "S1", group: "Ctrl", totalEvents: 100, populations: [{ name: "Live", count: 80 }] },
  ]);
  expect(summary.table.rows[0]![summary.table.columns.indexOf("Live %Total")]).toBe("80");
});
