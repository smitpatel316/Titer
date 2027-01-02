import assert from "node:assert/strict";
import { computeFlanaganRulon, parseFlanaganRulonText } from "../src/stats/column/flanagan-rulon-rel";
assert.equal(parseFlanaganRulonText("4 25").ok, true);
const r = computeFlanaganRulon({ varDiff: 4, varTotal: 25 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.reliability - 0.84) < 1e-12);
assert.equal(computeFlanaganRulon({ varDiff: -1, varTotal: 25 }).ok, false);
assert.equal(computeFlanaganRulon({ varDiff: 4, varTotal: 0 }).ok, false);
console.log("ok   flanagan-rulon-rel tests passed");
