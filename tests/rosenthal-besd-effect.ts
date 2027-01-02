import assert from "node:assert/strict";
import { computeRosenthalBesd } from "../src/stats/column/rosenthal-besd-effect";

// Classic Rosenthal & Rubin (1982) example: r = 0.32 -> 66% vs 34%
const r = computeRosenthalBesd({ inputType: "pearson-r", value: 0.32 });
assert.equal(r.ok, true);
if (r.ok) {
  assert.ok(Math.abs(r.treatmentSuccessPct - 66) < 1e-12);
  assert.ok(Math.abs(r.controlSuccessPct - 34) < 1e-12);
  assert.ok(Math.abs(r.relativeRisk - 66 / 34) < 1e-12);
  assert.ok(Math.abs(r.oddsRatio - (66 / 34) ** 2) < 1e-12);
  assert.equal(r.tableData.columns.length, 3);
}

// Cohen d round-trip
const d = computeRosenthalBesd({ inputType: "cohen-d", value: 0.8 });
assert.equal(d.ok, true);
if (d.ok) assert.ok(Math.abs(d.r - 0.8 / Math.sqrt(4.64)) < 1e-12);

// r = 0 -> impliedNnt = null, RR = OR = 1
const z = computeRosenthalBesd({ inputType: "pearson-r", value: 0 });
assert.equal(z.ok, true);
if (z.ok) {
  assert.equal(z.impliedNnt, null);
  assert.equal(z.relativeRisk, 1);
  assert.equal(z.oddsRatio, 1);
}

assert.equal(computeRosenthalBesd({ inputType: "pearson-r", value: 1 }).ok, false);
assert.equal(computeRosenthalBesd({ inputType: "bad" as never, value: 0.2 }).ok, false);
console.log("ok   rosenthal-besd-effect tests passed");
