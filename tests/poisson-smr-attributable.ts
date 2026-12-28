/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDirectStdRate, computePafLevin, computeSmrByar, parseDirectStrataText } from "../src/stats/column/poisson-smr-attributable";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("SMR exact Ulm CI and Byar approximation for O=15, E=10", () => {
  const r = computeSmrByar({ observed: 15, expected: 10 });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.smr - 1.5) < 1e-12);
  assert.ok(r.exactLo > 0.83 && r.exactLo < 0.85, `exactLo=${r.exactLo}`);
  assert.ok(r.exactHi > 2.46 && r.exactHi < 2.49, `exactHi=${r.exactHi}`);
  assert.ok(r.byarLo > 0.82 && r.byarLo < 0.86);
  assert.ok(r.pValue > 0.1 && r.pValue < 0.25, `p=${r.pValue}`);
  assert.equal(computeSmrByar({ observed: -1, expected: 10 }).ok, false);
  assert.equal(computeSmrByar({ observed: 2.5, expected: 10 }).ok, false);
});

check("Levin PAF exact identity and Miettinen/Fay-Feuer DSR + NaN label guard", () => {
  const p = computePafLevin({ prevalenceExposed: 0.2, rr: 3, rrLo: 2, rrHi: 4 });
  assert.ok(p.ok);
  assert.ok(Math.abs(p.paf - 2 / 7) < 1e-12);
  assert.ok(Math.abs(p.afe - 2 / 3) < 1e-12);
  assert.ok(p.pafLo !== null && p.pafHi !== null && p.pafLo < p.paf && p.paf < p.pafHi);

  assert.equal(parseDirectStrataText("NaN,5,1000,0.5\nB,10,1000,0.5").ok, false);
  const parsed = parseDirectStrataText("A,5,10000,0.4\nB,20,8000,0.35\nC,45,4000,0.25");
  assert.ok(parsed.ok);
  const dsr = computeDirectStdRate({ strata: parsed.strata });
  assert.ok(dsr.ok && dsr.ciLo < dsr.dsr && dsr.dsr < dsr.ciHi);
});

console.log(`\n${passed}/${passed} checks passed.`);
