import assert from "node:assert/strict";
import {
  computeAmikCmaxMic,
  computeAmikStartDose,
  computeAmikTwoPointKe,
  parseStrictFinite,
} from "../src/lib/amikacin-interval-pk-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const st = computeAmikStartDose({ weightKg: 70 });
assert.ok(st.ok && Math.abs(st.doseMg - 1050) < 1e-9);
const ke = computeAmikTwoPointKe({ c1: 24, t1Hr: 2, c2: 6, t2Hr: 8 });
assert.ok(ke.ok && Math.abs(ke.kePerHr - Math.log(4) / 6) < 1e-9 && Math.abs(ke.tHalfHr - 3) < 1e-9);
const mic = computeAmikCmaxMic({ cMaxMgL: 40, micMgL: 4 });
assert.ok(mic.ok && Math.abs(mic.ratio - 10) < 1e-9 && mic.attained);
assert.ok(!computeAmikStartDose({ weightKg: 0 }).ok);
assert.ok(!computeAmikTwoPointKe({ c1: 6, t1Hr: 2, c2: 24, t2Hr: 8 }).ok);
assert.ok(!computeAmikCmaxMic({ cMaxMgL: 40, micMgL: 0 }).ok);
console.log("1/1 amikacin-interval-pk-calc tests passed.");
