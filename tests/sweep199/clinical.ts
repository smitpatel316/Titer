// Sweep199 pins (UNRUN at lane time; drain FAIL-on-base/PASS + gate):
// delamanid asymmetric band doseMgBid null, TMP nearest-half
// per-dose consistency + below-half warning, teico/dalba/caspo
// second inputs reach their engines (source pins).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { computeDelaRegimen } from "../../src/lib/delamanid-pk-dosing-calc";
import { computeTmpSmxTablets } from "../../src/lib/trimethoprim-smx-pk-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("delamanid 20-<30kg asymmetric: doseMgBid null, 50+25=75", () => {
  const r = computeDelaRegimen({ band: "pediatric_20_30kg" });
  assert.ok(r.ok);
  assert.equal(r.doseMgBid, null);
  assert.equal(r.morningMg, 50); assert.equal(r.eveningMg, 25); assert.equal(r.dailyMg, 75);
  const adult = computeDelaRegimen({ band: "adult" });
  assert.ok(adult.ok && adult.doseMgBid === 100);
});

check("TMP nearest half consistent per-dose x doses/day", () => {
  // 400 mg/day DS = 2.5 tabs/day, q12h: per-dose exact 1.25 -> 1.5,
  // daily nearest must be 3.0 (was 2.5, contradicting per-dose).
  const r = computeTmpSmxTablets({ dailyTmpMg: 400, tabletStrength: "ds", dosesPerDay: 2 });
  assert.ok(r.ok);
  assert.equal(r.nearestHalfTabletsPerDose, 1.5);
  assert.equal(r.nearestHalfTabletsPerDay, 3);
});

check("TMP below half-tablet warns do not dispense zero", () => {
  const r = computeTmpSmxTablets({ dailyTmpMg: 10, tabletStrength: "ds", dosesPerDay: 3 });
  assert.ok(r.ok);
  assert.equal(r.nearestHalfTabletsPerDay, 0);
  assert.ok(r.roundingNote.includes("do NOT dispense zero"), r.roundingNote);
});

check("teico/dalba/caspo second inputs wired with labels", () => {
  const tei = readFileSync("src/components/teicoplanin-trough-pk-dialog.tsx", "utf8");
  assert.ok(tei.includes("mgPerKg: m, nDoses: n") && tei.includes('data-testid="tei-mgkg"') && tei.includes('data-testid="tei-ndoses"'));
  const dal = readFileSync("src/components/dalbavancin-pk-dosing-dialog.tsx", "utf8");
  assert.ok(dal.includes("durationMin: d") && dal.includes('data-testid="dal-dur"'));
  const cas = readFileSync("src/components/caspofungin-pk-dosing-dialog.tsx", "utf8");
  assert.ok(cas.includes("volumeMl: ml, durationMin: min") && cas.includes('data-testid="caspo-vol"') && cas.includes('data-testid="caspo-dur"'));
});

console.log(`sweep199 clinical: ${passed} checks`);
