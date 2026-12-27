import assert from "node:assert/strict";
import {
  analyzeCrossoverBioequivalence,
  parseCrossoverRows,
  type CrossoverRow,
} from "../src/stats/grouped/crossover-bioequivalence-suite";

// Check 1: Bioequivalent 2x2 crossover passes 80-125% ABE with GMR near 100%
const passRows: CrossoverRow[] = [
  { sequence: "RT", p1: 102.4, p2: 105.1 },
  { sequence: "RT", p1: 95.8, p2: 92.3 },
  { sequence: "RT", p1: 118.2, p2: 121.0 },
  { sequence: "RT", p1: 88.5, p2: 90.2 },
  { sequence: "TR", p1: 104.0, p2: 101.8 },
  { sequence: "TR", p1: 93.2, p2: 95.6 },
  { sequence: "TR", p1: 120.5, p2: 118.1 },
  { sequence: "TR", p1: 89.7, p2: 88.0 },
];
const passRes = analyzeCrossoverBioequivalence(passRows);
assert.equal(passRes.ok, true);
assert.ok(passRes.gmrPct > 97 && passRes.gmrPct < 103, `GMR=${passRes.gmrPct}`);
assert.equal(passRes.abePass, true);
assert.equal(passRes.verdict, "PASS (ABE 80–125%)");

// Check 2: Shifted 1.4x test formulation fails ABE
const failRows: CrossoverRow[] = passRows.map((r) =>
  r.sequence === "RT" ? { ...r, p2: r.p2 * 1.4 } : { ...r, p1: r.p1 * 1.4 },
);
const failRes = analyzeCrossoverBioequivalence(failRows);
assert.equal(failRes.ok, true);
assert.equal(failRes.abePass, false);
assert.ok(failRes.gmrPct > 135);

// Check 3: Validation guards
assert.equal(parseCrossoverRows("XX, 100, 100").ok, false);
assert.equal(parseCrossoverRows("RT, 0, 100").ok, false);
assert.equal(
  analyzeCrossoverBioequivalence([
    { sequence: "RT", p1: 100, p2: 100 },
    { sequence: "TR", p1: 100, p2: 100 },
    { sequence: "TR", p1: 100, p2: 100 },
    { sequence: "TR", p1: 100, p2: 100 },
    { sequence: "TR", p1: 100, p2: 100 },
    { sequence: "TR", p1: 100, p2: 100 },
  ]).ok,
  false,
);

console.log("crossover-bioequivalence-suite: 3/3 checks passed");
