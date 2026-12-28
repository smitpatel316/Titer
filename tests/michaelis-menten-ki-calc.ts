import assert from "node:assert/strict";
import { computeChengPrusoff, computeMichaelisMenten } from "../src/lib/michaelis-menten-ki-calc";
let passed = 0;
const mm = computeMichaelisMenten({ vmax: 100, km: 50, substrate: 50 });
assert.equal(mm.ok, true);
if (mm.ok) { assert.equal(mm.velocity, 50); assert.equal(mm.fractionVmax, 0.5); assert.equal(mm.substrateFor90Pct, 450); }
passed++;
const ki = computeChengPrusoff({ ic50: 200, substrate: 50, km: 50, inhibitor: 100 });
assert.equal(ki.ok, true);
if (ki.ok) { assert.equal(ki.ki, 100); assert.equal(ki.shiftFactor, 2); assert.equal(ki.apparentKm, 100); }
const back = computeChengPrusoff({ ki: 100, substrate: 150, km: 50 });
assert.equal(back.ok, true);
if (back.ok) assert.equal(back.ic50, 400);
passed++;
assert.equal(computeMichaelisMenten({ vmax: 100, km: 0, substrate: 50 }).ok, false);
assert.equal(computeChengPrusoff({ ic50: 200, ki: 100, substrate: 50, km: 50 }).ok, false);
assert.equal(computeChengPrusoff({ substrate: 50, km: 50 }).ok, false);
passed++;
console.log(`michaelis-menten-ki-calc: ${passed}/3 checks passed`);
