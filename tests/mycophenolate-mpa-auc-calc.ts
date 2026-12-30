import assert from "node:assert/strict";
import {
  computeMpaDoseAdjust,
  computeMpaLssAuc,
  computeMpaSaltConvert,
  parseStrictFinite,
} from "../src/lib/mycophenolate-mpa-auc-calc";

assert.equal(parseStrictFinite("2.0"), 2.0);
assert.equal(parseStrictFinite(""), null);
const auc = computeMpaLssAuc({ c0MgL: 2.0, c05MgL: 8.0, c2MgL: 6.0 });
assert.ok(auc.ok && Math.abs(auc.auc012MgHrL - 41.39) < 1e-9 && auc.inTarget);
const adj = computeMpaDoseAdjust({ currentDoseMg: 1000, measuredAuc: 24, targetAuc: 45 });
assert.ok(adj.ok && Math.abs(adj.newDoseMg - 1875) < 1e-9);
const salt = computeMpaSaltConvert({ mmfDoseMg: 1000 });
assert.ok(salt.ok && Math.abs(salt.ecMpsEquivMg - 720) < 1e-9);
assert.ok(!computeMpaLssAuc({ c0MgL: -1, c05MgL: 8, c2MgL: 6 }).ok);
assert.ok(!computeMpaDoseAdjust({ currentDoseMg: 1000, measuredAuc: 0 }).ok);
assert.ok(!computeMpaSaltConvert({ mmfDoseMg: 0 }).ok);
console.log("1/1 mycophenolate-mpa-auc-calc tests passed.");
