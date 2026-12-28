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

// CodeRabbit #817: zero substrate / zero inhibitor are valid controls.
const zeroSub = computeMichaelisMenten({ vmax: 100, km: 50, substrate: 0 });
assert.equal(zeroSub.ok, true);
if (zeroSub.ok) assert.equal(zeroSub.velocity, 0);
const zeroInh = computeChengPrusoff({ ic50: 200, substrate: 50, km: 50, inhibitor: 0 });
assert.equal(zeroInh.ok, true);
if (zeroInh.ok) assert.equal(zeroInh.apparentKm, 50);
passed++;
console.log(`michaelis-menten-ki-calc: ${passed}/4 checks passed`);
