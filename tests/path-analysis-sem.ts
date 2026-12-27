import assert from "node:assert/strict";
import { fitPathAnalysis, parsePathRows } from "../src/stats/multiple/path-analysis-sem";

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

// Check 1: Clean serial chain X -> M1 -> M2 -> Y recovers strong indirect effect & low SRMR
const r1 = rng(42);
const serialMat = Array.from({ length: 16 }, () => {
  const x = r1() * 2;
  const m1 = 0.8 * x + r1() * 0.7;
  const m2 = 0.8 * m1 + r1() * 0.7;
  const y = 0.8 * m2 + 0.15 * x + r1() * 0.4;
  return [+x.toFixed(2), +m1.toFixed(2), +m2.toFixed(2), +y.toFixed(2)];
});
const fSer = fitPathAnalysis(serialMat, "serial");
const fSat = fitPathAnalysis(serialMat, "saturated");
assert.equal(fSer.ok, true);
assert.equal(fSat.ok, true);
assert.ok(fSer.serialIndirect > 0.3, `indirect=${fSer.serialIndirect}`);
assert.ok(fSer.srmr < 0.08, `srmr=${fSer.srmr}`);
assert.ok(fSat.srmr < 1e-10, `sat srmr=${fSat.srmr}`);

// Check 2: Strong omitted X -> M2 path raises serial SRMR while saturated stays ~0
const directBypass = Array.from({ length: 16 }, () => {
  const x = r1() * 2;
  const m1 = 0.2 * x + r1() * 0.8;
  const m2 = 0.9 * x + r1() * 0.4;
  const y = 0.8 * m2 + r1() * 0.4;
  return [x, m1, m2, y];
});
const fBypassSer = fitPathAnalysis(directBypass, "serial");
const fBypassSat = fitPathAnalysis(directBypass, "saturated");
assert.equal(fBypassSer.ok, true);
assert.equal(fBypassSat.ok, true);
assert.ok(fBypassSer.srmr > 0.15, `expected high SRMR, got ${fBypassSer.srmr}`);
assert.ok(fBypassSat.srmr < 1e-10);

// Check 3: Validation guards
assert.equal(fitPathAnalysis(serialMat.slice(0, 5), "serial").ok, false);
assert.equal(
  fitPathAnalysis(
    serialMat.map((r) => [r[0], 5, r[2], r[3]]),
    "serial",
  ).ok,
  false,
);
assert.equal(parsePathRows("1, 2, 3").ok, false);

console.log("path-analysis-sem: 3/3 checks passed");
