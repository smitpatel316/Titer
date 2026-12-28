import assert from "node:assert/strict";
import { computeClsiEp06Linearity, parseEp06Text } from "../src/stats/xy/clsi-ep06-linearity";

const linRows = [
  { x: 10, y: 10.2 }, { x: 20, y: 19.8 }, { x: 40, y: 40.3 },
  { x: 60, y: 59.7 }, { x: 80, y: 80.5 }, { x: 100, y: 99.6 },
];

// 1. Linear dataset passes & is x-scale invariant
const lin = computeClsiEp06Linearity({ rows: linRows, adlPct: 10 });
assert.equal(lin.ok, true);
assert.equal(lin.verdict, "Linear");
assert.equal(lin.selectedDegree, 1);
const scaled = computeClsiEp06Linearity({ rows: linRows.map((r) => ({ x: r.x * 1e5, y: r.y })), adlPct: 10 });
assert.equal(scaled.ok, true);
assert.ok(Math.abs(scaled.pQuadVsLin - lin.pQuadVsLin) < 1e-8);

// 2. Strongly curved dataset flagged Nonlinear
const curved = computeClsiEp06Linearity({
  rows: [1, 2, 3, 4, 5, 6].map((x) => ({ x, y: x * 10 + x * x * 4 })),
  adlPct: 5,
});
assert.equal(curved.ok, true);
assert.equal(curved.verdict, "Nonlinear");
assert.ok(curved.maxDeviationPct > 5);

// 3. Guards & parser
assert.equal(computeClsiEp06Linearity({ rows: linRows.slice(0, 4) }).ok, false);
assert.equal(parseEp06Text("conc, y\n1, 1\n2, 2").ok, true);
assert.equal(parseEp06Text("NaN, 1\n2, 2").ok, false);

console.log("clsi-ep06-linearity: 3/3 checks passed");
