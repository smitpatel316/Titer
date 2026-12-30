// Sweep 190 lane B pins: new stats Batches 120-123 (prediction error,
// Seahorse OCR, mutual information, DNA library molarity panel).
// UNRUN (code-reading sweep; gate runs these).
import assert from "node:assert/strict";
import { computePredictionErrorMetrics } from "../../src/stats/xy/prediction-error-metrics";
import { computeSeahorseOcr } from "../../src/stats/column/seahorse-ocr-bioenergetics";
import { computeMutualInformation } from "../../src/stats/grouped/mutual-information-contingency";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("prediction: unrepresentable MAPE degrades to null, finite RMSE kept", () => {
  const r = computePredictionErrorMetrics({ pairs: [
    { observed: 1e-320, predicted: 1e-10 }, { observed: 1, predicted: 1 }] });
  assert.ok(r.ok && r.mapePct === null && Number.isFinite(r.rmse) && r.rmse > 0);
});

check("prediction: overflow R2 is null and not labelled constant-observed", () => {
  const r = computePredictionErrorMetrics({ pairs: [
    { observed: 1, predicted: 1e200 }, { observed: 2, predicted: 2 }] });
  assert.ok(r.ok && r.r2 === null);
  const row = r.tableData.rows.find((row) => String(row[0]).startsWith("R2"));
  assert.ok(row && !String(row[1]).includes("observed constant)"));
});

check("seahorse: negative maximal/spare capacity warns", () => {
  // basalResp 90, ATP 60, leak 30 all >= 0, but maximal = 5-10 = -5.
  const r = computeSeahorseOcr({ phases: [100, 40, 5, 10] });
  assert.ok(r.ok && r.maximalRespiration === -5 && r.spareCapacity === -95);
  const note = r.tableData.rows.find((row) => row[0] === "Note");
  assert.ok(note && String(note[1]).startsWith("Warning"));
  const good = computeSeahorseOcr({ phases: [100, 40, 180, 10] });
  assert.ok(good.ok && !String(good.tableData.rows.at(-1)?.[1]).startsWith("Warning"));
});

check("mutual info: scale invariance at 1e200, independent table MI ~ 0", () => {
  const big = computeMutualInformation({ counts: [[1e200, 0], [0, 1e200]] });
  assert.ok(big.ok && Math.abs(big.miBits - 1) < 1e-12 && big.normalizedMi === 1);
  const ind = computeMutualInformation({ counts: [[5, 5], [5, 5]] });
  assert.ok(ind.ok && ind.miBits >= 0 && ind.miBits < 1e-12);
});

console.log(`${passed}/4 sweep190 lane-b-stats pins passed.`);
