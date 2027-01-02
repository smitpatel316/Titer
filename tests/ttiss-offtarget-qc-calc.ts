import assert from "node:assert/strict";
import { computeTtissBalanceQc, computeTtissGuideSpec, computeTtissPoolMix } from "../src/lib/ttiss-offtarget-qc-calc";

const m = computeTtissPoolMix({ guideCount: 24, ngPerGuidePlasmid: 50, cas9PlasmidNg: 1500, dsodnPmol: 25, replicates: 3, overagePct: 10 });
assert.equal(m.ok, true);
if (m.ok) {
  assert.equal(m.totalDnaNgPerRxn, 2700);
  assert.equal(m.tableData.columns.length, 3);
}

const s = computeTtissGuideSpec({ onTargetReads: 18000, offTargetReads: 2000, topOffTargetReads: 900, minSpecPct: 85 });
assert.equal(s.ok, true);
if (s.ok) {
  assert.ok(Math.abs(s.specificityIndexPct - 90) < 1e-12);
  assert.ok(Math.abs(s.topOffTargetSharePct - 4.5) < 1e-12);
}

const b = computeTtissBalanceQc({ guidesExpected: 24, guidesDetected: 23, maxGuideReads: 45000, minGuideReads: 9000, maxFoldSpread: 10 });
assert.equal(b.ok, true);
if (b.ok) assert.ok(Math.abs(b.maxToMinFoldSpread - 5) < 1e-12);

assert.equal(computeTtissGuideSpec({ onTargetReads: 100, offTargetReads: 20, topOffTargetReads: 30, minSpecPct: 50 }).ok, false);
assert.equal(computeTtissBalanceQc({ guidesExpected: 10, guidesDetected: 12, maxGuideReads: 100, minGuideReads: 50, maxFoldSpread: 5 }).ok, false);
console.log("ok   ttiss-offtarget-qc-calc tests passed");
