// Sweep 208 pins (UNRUN at filing; drain runs): zero is a valid input
// in the multiplication direction of Batch 226 tools (result is 0,
// defined), and fractional tablets per day (half-tablet dosing) is
// valid. Division directions still reject zero denominators.
import assert from "node:assert/strict";
import { computeAmsMass, computeAmsVolume } from "../../src/lib/antibody-mass-per-sample-check-calc";
import { computeCdtTotal } from "../../src/lib/calorie-deficit-total-check-calc";
import { computeCfcTotal } from "../../src/lib/culture-flask-count-check-calc";
import { computeDmlMass } from "../../src/lib/dna-mass-per-lane-check-calc";
import { computeEurUnits } from "../../src/lib/enzyme-units-per-reaction-check-calc";
import { computeEstTotal } from "../../src/lib/exercise-session-total-duration-check-calc";
import { computeEpdAuc } from "../../src/lib/exposure-per-dose-check-calc";
import { computeIbcTotal } from "../../src/lib/infusion-bag-count-check-calc";
import { computeSrrRise, computeSrrSlope } from "../../src/lib/slope-rise-run-check-calc";
import { computeMcdDays, computeMcdTablets } from "../../src/lib/medication-course-days-check-calc";

const zero = (r: { ok: boolean }, field: string, label: string) => {
  assert.ok(r.ok, label);
  assert.equal((r as Record<string, unknown>)[field], 0, label);
};
zero(computeAmsMass({ antibodyConcentrationUgPerMl: 0, sampleVolumeMl: 0.5 }), "antibodyMassUg", "zero antibody concentration -> 0 ug");
zero(computeCdtTotal({ dailyDeficitKcal: 0, dayCount: 14 }), "totalDeficitKcal", "zero daily deficit -> 0 kcal");
zero(computeCfcTotal({ flaskCount: 4, mediaPerFlaskMl: 0 }), "totalMediaMl", "zero media per flask -> 0 mL");
zero(computeDmlMass({ dnaConcentrationNgPerUl: 50, loadingVolumeUl: 0 }), "dnaMassNg", "zero loading volume -> 0 ng");
zero(computeEurUnits({ enzymeActivityUnitsPerUl: 5, enzymeVolumeUl: 0 }), "enzymeUnits", "zero enzyme volume -> 0 units");
zero(computeEstTotal({ sessionCount: 12, minutesPerSession: 0 }), "totalDurationMinutes", "zero minutes per session -> 0 min");
zero(computeEpdAuc({ exposurePerDoseHourPerL: 4, doseMg: 0 }), "aucMgHourPerL", "zero dose -> 0 AUC");
zero(computeIbcTotal({ bagCount: 3, volumePerBagMl: 0 }), "totalInfusionVolumeMl", "zero volume per bag -> 0 mL");
zero(computeSrrRise({ slopeValue: 2, runValue: 0 }), "riseValue", "zero run -> 0 rise");
// Division directions still reject zero denominators.
assert.ok(!computeAmsVolume({ antibodyMassUg: 0, antibodyConcentrationUgPerMl: 0 }).ok);
assert.ok(!computeSrrSlope({ riseValue: 0, runValue: 0 }).ok);
// Half-tablet dosing: 84 tablets at 0.5/day = 168 days; inverse exact.
const days = computeMcdDays({ totalTabletCount: 84, tabletsPerDay: 0.5 });
assert.ok(days.ok && days.courseDays === 168, "fractional tablets per day accepted");
const tabs = computeMcdTablets({ courseDays: 42, tabletsPerDay: 0.5 });
assert.ok(tabs.ok && tabs.totalTabletCount === 21, "fractional rate, whole total");
// Genuinely fractional implied counts / zero rate still reject.
assert.ok(!computeMcdDays({ totalTabletCount: 10, tabletsPerDay: 0.3 }).ok);
assert.ok(!computeMcdTablets({ courseDays: 10, tabletsPerDay: 0.35 }).ok);
assert.ok(!computeMcdDays({ totalTabletCount: 84, tabletsPerDay: 0 }).ok);
// Nonnumeric zero-like inputs reject in the relaxed fields (CR #1052):
// "" / false / [] coerce to 0 under >= and must not succeed as zero.
for (const bad of ["", false, []] as unknown[]) {
  assert.ok(!computeAmsMass({ antibodyConcentrationUgPerMl: bad as number }).ok);
  assert.ok(!computeCdtTotal({ dailyDeficitKcal: bad as number }).ok);
  assert.ok(!computeCfcTotal({ mediaPerFlaskMl: bad as number }).ok);
  assert.ok(!computeDmlMass({ loadingVolumeUl: bad as number }).ok);
  assert.ok(!computeEurUnits({ enzymeVolumeUl: bad as number }).ok);
  assert.ok(!computeEstTotal({ minutesPerSession: bad as number }).ok);
  assert.ok(!computeEpdAuc({ doseMg: bad as number }).ok);
  assert.ok(!computeIbcTotal({ volumePerBagMl: bad as number }).ok);
}
// Positive product rounding to zero rejects; zero course days stays 0.
assert.ok(!computeMcdTablets({ courseDays: 1, tabletsPerDay: 1e-10 }).ok);
const zeroDays = computeMcdTablets({ courseDays: 0, tabletsPerDay: 0.5 });
assert.ok(zeroDays.ok && zeroDays.totalTabletCount === 0);
// Whole tolerance applies before the limit: implied values a float
// hair above 10000000 that round to the limit are accepted, genuine
// over-limit values still reject.
const atLimitDays = computeMcdDays({ totalTabletCount: 10000000, tabletsPerDay: 0.999999999999999 });
assert.ok(atLimitDays.ok && atLimitDays.courseDays === 10000000, "tolerance before days limit");
const atLimitTabs = computeMcdTablets({ courseDays: 10000000, tabletsPerDay: 1.000000000000001 });
assert.ok(atLimitTabs.ok && atLimitTabs.totalTabletCount === 10000000, "tolerance before tablets limit");
assert.ok(!computeMcdDays({ totalTabletCount: 10000000, tabletsPerDay: 0.5 }).ok);
assert.ok(!computeMcdTablets({ courseDays: 10000000, tabletsPerDay: 2 }).ok);
console.log("ok   sweep208 math tests passed");
