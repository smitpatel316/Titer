import assert from "node:assert/strict";
import {
  computeColistinLoadCba,
  computeColistinMaintCrcl,
  computeColistinMuConvert,
  parseStrictFinite,
} from "../src/lib/colistin-cba-pk-dosing-calc";

assert.equal(parseStrictFinite("70"), 70);
assert.equal(parseStrictFinite("  "), null);
const ld = computeColistinLoadCba({ weightKg: 70 });
assert.ok(ld.ok && ld.loadCbaMg === 280);
const cap = computeColistinLoadCba({ weightKg: 100 });
assert.ok(cap.ok && cap.loadCbaMg === 300);
const mt = computeColistinMaintCrcl({ crclMlMin: 60 });
assert.ok(mt.ok && mt.dailyCbaMg === 240 && mt.q12hCbaMg === 120);
const mu = computeColistinMuConvert({ millionUnits: 9 });
assert.ok(mu.ok && mu.cbaMg === 297 && mu.cmsMg === 720);
assert.ok(!computeColistinLoadCba({ weightKg: 0 }).ok);
assert.ok(!computeColistinMaintCrcl({ crclMlMin: -1 }).ok);
console.log("1/1 colistin-cba-pk-dosing-calc tests passed.");
