import assert from "node:assert/strict";
import {
  computeBioreactorGrowth,
  computeOxygenTransfer,
  computeSpecificProductivity,
  parseStrictFinite,
} from "../src/lib/bioprocess-bioreactor";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("growth computes exact doublings, doubling time, and log-mean IVCD", () => {
  const g = computeBioreactorGrowth({ vcd0: 0.5, vcd1: 4.0, dtHours: 72 });
  assert.ok(g.ok);
  assert.ok(Math.abs(g.doublings - 3) < 1e-12);
  assert.ok(g.doublingTimeHr !== null && Math.abs(g.doublingTimeHr - 24) < 1e-12);
  assert.ok(Math.abs(g.muPerHr - Math.LN2 / 24) < 1e-12);
  assert.ok(Math.abs(g.ivcdLogMean - 10.5 / Math.log(8)) < 1e-12);

  const flat = computeBioreactorGrowth({ vcd0: 2.0, vcd1: 2.0, dtHours: 48 });
  assert.ok(flat.ok);
  assert.equal(flat.doublingTimeHr, null);
  assert.ok(Math.abs(flat.ivcdLogMean - 4.0) < 1e-12);
});

check("specific productivity computes exact qP, volumetric productivity, and harvest mass", () => {
  const q = computeSpecificProductivity({
    titerMgPerL: 1200,
    titer0MgPerL: 0,
    ivcdMillionCellDayPerMl: 60,
    volumeL: 2,
    days: 12,
  });
  assert.ok(q.ok);
  assert.ok(Math.abs(q.qpPgPerCellDay - 20) < 1e-12);
  assert.ok(Math.abs(q.volumetricMgPerLDay - 100) < 1e-12);
  assert.ok(Math.abs(q.totalHarvestGrams - 2.4) < 1e-12);
});

check("oxygen transfer computes OUR/OTR sufficiency and rejects invalid inputs", () => {
  const ok = computeOxygenTransfer({
    vcdMillionPerMl: 10,
    qO2PmolPerCellHr: 0.2,
    cStarMm: 0.21,
    doPct: 40,
    klaPerHr: 25,
  });
  assert.ok(ok.ok);
  assert.ok(Math.abs(ok.ourMmPerHr - 2.0) < 1e-12);
  assert.ok(Math.abs(ok.otrMmPerHr - 3.15) < 1e-12);
  assert.equal(ok.sufficient, true);

  const lim = computeOxygenTransfer({
    vcdMillionPerMl: 10,
    qO2PmolPerCellHr: 0.2,
    cStarMm: 0.21,
    doPct: 40,
    klaPerHr: 10,
  });
  assert.ok(lim.ok);
  assert.ok(Math.abs(lim.otrMmPerHr - 1.26) < 1e-12);
  assert.equal(lim.sufficient, false);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(parseStrictFinite("  "), null);
  assert.equal(
    computeOxygenTransfer({ vcdMillionPerMl: 10, qO2PmolPerCellHr: 0.2, cStarMm: 0.21, doPct: 100, klaPerHr: 25 }).ok,
    false,
  );
  assert.equal(
    computeSpecificProductivity({ titerMgPerL: 100, titer0MgPerL: 200, ivcdMillionCellDayPerMl: 10, volumeL: 1, days: 5 }).ok,
    false,
  );
  assert.equal(computeBioreactorGrowth({ vcd0: 0, vcd1: 4, dtHours: 24 }).ok, false);
});

console.log(`bioprocess-bioreactor: ${passed} passed`);
