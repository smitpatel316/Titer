import assert from "node:assert/strict";
import {
  computeEnzymeKcat,
  computeKcatFromSpecAct,
  computeMorrisonKi,
} from "../src/lib/enzyme-turnover-kcat-calc";

let passed = 0;

// 1. Exact kcat, kcat/Km, turnover ms
const k = computeEnzymeKcat({ vmaxUmPerMin: 6, enzymeNm: 10, kmUm: 5 });
assert.equal(k.ok, true);
if (k.ok) {
  assert.ok(Math.abs(k.kcatPerSec - 10) < 1e-9);
  assert.ok(Math.abs(k.effPerMSec - 2e6) < 1e-3);
  assert.ok(Math.abs(k.turnoverMs - 100) < 1e-9);
}
passed++;

// 2. Specific activity to kcat
const sa = computeKcatFromSpecAct({ specActUMg: 120, mwKda: 60, nSites: 2 });
assert.equal(sa.ok, true);
if (sa.ok) {
  assert.ok(Math.abs(sa.kcatPerSec - 60) < 1e-9);
  assert.ok(Math.abs(sa.kcatPerMin - 3600) < 1e-9);
}
passed++;

// 3. Cheng-Prusoff, Morrison tight-binding flag + strict rejections
const m = computeMorrisonKi({ ic50Nm: 100, substrateUm: 10, kmUm: 10, enzymeNm: 20 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.ok(Math.abs(m.kiCpNm - 50) < 1e-9);
  assert.ok(m.kiMorrisonNm !== null && Math.abs(m.kiMorrisonNm - 90) < 1e-9);
  assert.equal(m.tightBinding, true);
}
assert.equal(computeEnzymeKcat({ vmaxUmPerMin: 0, enzymeNm: 10, kmUm: 5 }).ok, false);
assert.equal(computeKcatFromSpecAct({ specActUMg: 100, mwKda: 50, nSites: 1.5 }).ok, false);
assert.equal(computeMorrisonKi({ ic50Nm: 100, substrateUm: -1, kmUm: 10, enzymeNm: 20 }).ok, false);
passed++;

console.log(`enzyme-turnover-kcat-calc: ${passed}/3 checks passed`);
