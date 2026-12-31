import assert from "node:assert/strict";
import { computeAmkNtmDose, computeAmkSafetyGate, computeAmkTdmGate } from "../src/lib/amikacin-ntm-pk-dosing-calc";
const d = computeAmkNtmDose({ weightKg: 60, schedule: "tiw" });
assert.equal(d.ok, true); assert.equal(d.doseMg, 1500);
assert.equal(computeAmkNtmDose({ weightKg: 60, schedule: "weekly" }).ok, false);
// ATS/ERS/ESCMID/IDSA peak targets are schedule-aware (2.48.0):
// 35-45 ug/mL daily, 65-80 ug/mL TIW.
const t = computeAmkTdmGate({ peakUgMl: 42, troughUgMl: 1.5, schedule: "daily" });
assert.equal(t.ok, true); assert.ok(t.status.startsWith("TARGET"));
const tTiwLow = computeAmkTdmGate({ peakUgMl: 42, troughUgMl: 1.5, schedule: "tiw" });
assert.equal(tTiwLow.ok, true); assert.ok(tTiwLow.status.startsWith("SUBTHERAPEUTIC"));
const tTiw = computeAmkTdmGate({ peakUgMl: 70, troughUgMl: 1.5, schedule: "tiw" });
assert.equal(tTiw.ok, true); assert.ok(tTiw.status.startsWith("TARGET"));
const s = computeAmkSafetyGate({ scrRiseMgDl: 0.1, hearingShiftDb: 0 });
assert.equal(s.ok, true); assert.ok(s.status.startsWith("CONTINUE"));
assert.equal(computeAmkSafetyGate({ hearingShiftDb: 200 }).ok, false);
console.log("ok   amikacin-ntm-pk-dosing-calc tests passed");
