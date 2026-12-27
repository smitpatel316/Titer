import assert from "node:assert/strict";
import {
  computeAssociationKinetics,
  computeSprAffinity,
  computeSprRmax,
  parseStrictFinite,
} from "../src/lib/spr-kinetic-binding";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("SPR affinity computes exact KD, half-life, residence time, and ΔG°", () => {
  const a = computeSprAffinity({ konPerMSec: 1e6, koffPerSec: 0.001, tempC: 25 });
  assert.ok(a.ok);
  assert.ok(Math.abs(a.kdNm - 1.0) < 1e-12);
  assert.ok(Math.abs(a.tHalfMin - Math.LN2 / 0.06) < 1e-12);
  assert.ok(Math.abs(a.residenceMin - 1 / 0.06) < 1e-12);
  assert.ok(a.deltaGKcalMol < -12 && a.deltaGKcalMol > -13);
});

check("association kinetics computes exact kobs, equilibrium occupancy, and t95", () => {
  const k = computeAssociationKinetics({ konPerMSec: 1e6, koffPerSec: 0.001, concNm: 10 });
  assert.ok(k.ok);
  assert.ok(Math.abs(k.kobsPerSec - 0.011) < 1e-12);
  assert.ok(Math.abs(k.feqPct - (10 / 11) * 100) < 1e-10);
  assert.ok(Math.abs(k.t95Sec - Math.log(20) / 0.011) < 1e-10);
});

check("Rmax computes exact signal & recommended loading and rejects invalid inputs", () => {
  const r = computeSprRmax({
    ligandMwDa: 150000,
    analyteMwDa: 50000,
    immobilizedRu: 150,
    stoichiometry: 1,
    activePct: 100,
    targetRmaxRu: 50,
  });
  assert.ok(r.ok);
  assert.ok(Math.abs(r.rmaxRu - 50) < 1e-12);
  assert.ok(Math.abs(r.recommendedRlRu - 150) < 1e-12);

  assert.equal(parseStrictFinite(""), null);
  assert.equal(computeSprAffinity({ konPerMSec: 0, koffPerSec: 0.001 }).ok, false);
  assert.equal(
    computeSprRmax({ ligandMwDa: 100, analyteMwDa: 50, immobilizedRu: 10, stoichiometry: 1, activePct: 120, targetRmaxRu: 5 }).ok,
    false,
  );
});

console.log(`spr-kinetic-binding: ${passed} passed`);
