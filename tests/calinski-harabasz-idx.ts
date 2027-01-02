import assert from "node:assert/strict";
import { computeCalinskiHarabasz, parseCalinskiGroupsText } from "../src/stats/column/calinski-harabasz-idx";

// 2 clusters: [0, 2] (mean 1, ssw=2), [10, 12] (mean 11, ssw=2) -> grandMean=6, ssb=2*25+2*25=100, ssw=4
// CH = (100 / 1) / (4 / 2) = 50
const exact = computeCalinskiHarabasz({ groups: [[0, 2], [10, 12]] });
assert.equal(exact.ok, true);
if (exact.ok) {
  assert.ok(Math.abs(exact.chIndex - 50) < 1e-12);
  assert.ok(Math.abs((exact.ssBetween as number) - 100) < 1e-12);
  assert.ok(Math.abs((exact.ssWithin as number) - 4) < 1e-12);
  assert.equal(exact.k, 2);
  assert.equal(exact.totalN, 4);
  assert.equal(exact.tableData.columns.length, 3);
}

// Scale-invariant overflow check
const huge = computeCalinskiHarabasz({ groups: [[0, 2e200], [10e200, 12e200]] });
assert.equal(huge.ok, true);
if (huge.ok) assert.ok(Math.abs(huge.chIndex - 50) < 1e-9);

assert.equal(computeCalinskiHarabasz({ groups: [[1], [2]] }).ok, false);
assert.equal(computeCalinskiHarabasz({ groups: [[5, 5], [10, 10]] }).ok, false);
assert.equal(parseCalinskiGroupsText("1, 2, 3").ok, false);
console.log("ok   calinski-harabasz-idx tests passed");
