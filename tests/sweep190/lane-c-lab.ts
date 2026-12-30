// Sweep 190 Lane C pins (UNRUN at sweep time): new lab/clinical
// tools in Batches 120-123.
import assert from "node:assert/strict";
import { computeCaprini } from "../../src/lib/abcd2-hasbled-caprini-calc";
import { computeIsoClass05 } from "../../src/lib/cleanroom-iso-class-calc";
import {
  computeInsulinBasalShare,
  computeInsulinCarbRatio,
  computeInsulinCorrectionFactor,
} from "../../src/lib/insulin-tdd-rules-calc";
import { computeAucMic } from "../../src/lib/pkpd-target-attainment-calc";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("Caprini scores above the old arbitrary 40 cap are banded", () => {
  const r = computeCaprini({ score: 45 });
  assert.ok(r.ok && r.band === "highest VTE risk");
  assert.ok(!computeCaprini({ score: -1 }).ok);
  assert.ok(!computeCaprini({ score: 4.5 }).ok);
});

check("ISO 0.5 um classification includes the ISO 2 limit (4/m3)", () => {
  const iso2 = computeIsoClass05({ particlesPerM3: 4 });
  assert.ok(iso2.ok && iso2.isoClass === 2);
  const iso3 = computeIsoClass05({ particlesPerM3: 5 });
  assert.ok(iso3.ok && iso3.isoClass === 3);
  const iso5 = computeIsoClass05({ particlesPerM3: 3520 });
  assert.ok(iso5.ok && iso5.isoClass === 5);
});

check("AUC24/MIC above 600 is above the vancomycin target range", () => {
  const above = computeAucMic({ auc24Mic: 700 });
  assert.ok(above.ok && above.band.startsWith("above 600"));
  const within = computeAucMic({ auc24Mic: 600 });
  assert.ok(within.ok && within.band.startsWith("within 400-600"));
  const fq = computeAucMic({ auc24Mic: 150 });
  assert.ok(fq.ok && fq.band.includes("125"));
});

check("insulin rules reject TDDs that overflow/underflow the estimate", () => {
  assert.ok(!computeInsulinCorrectionFactor({ tddUnits: 1e-320 }).ok);
  assert.ok(!computeInsulinCarbRatio({ tddUnits: 1e-320 }).ok);
  assert.ok(!computeInsulinBasalShare({ tddUnits: 5e-324 }).ok);
  const ok = computeInsulinCorrectionFactor({ tddUnits: 50 });
  assert.ok(ok.ok && ok.value === 36);
});

console.log(`${passed}/${passed} sweep190 lane-c lab pins passed.`);
