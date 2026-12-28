/// <reference types="node" />
import assert from "node:assert/strict";
import { computeEscalationCohorts, computeMabelRoDose, computeMrsdSafetyMargin } from "../src/lib/first-in-human-mabel-calc";

const mb = computeMabelRoDose({ targetRoPct: 10, kdNm: 1, mwKda: 150, vdMlKg: 50, bodyWeightKg: 70 });
assert.equal(mb.ok, true);
if (mb.ok) assert.ok(mb.mabelDoseMg > 0 && mb.mabelDoseUgKg > 0);
const mr = computeMrsdSafetyMargin({ noaelMgKg: 10, animalKm: 12, safetyFactor: 10, mabelMgKg: 0.05 });
assert.equal(mr.ok && mr.driver, "MABEL");
const es = computeEscalationCohorts({ startDoseMg: 0.1, cohorts: 5, scheme: "modified-fibonacci" });
assert.equal(es.ok && es.dosesMg.length === 5 && es.dosesMg[4] > es.dosesMg[0], true);
assert.equal(computeMabelRoDose({ targetRoPct: 80, kdNm: 1, mwKda: 150, vdMlKg: 50 }).ok, false);
console.log("1/1 first-in-human-mabel-calc tests passed.");
