import assert from "node:assert/strict";
import { computeCochranArmitageExact, parseCochranArmitageText } from "../src/stats/column/cochran-armitage-exact";
const p = parseCochranArmitageText("0 5 45\n1 12 38\n2 22 28\n3 30 20");
assert.equal(p.ok, true);
const r = computeCochranArmitageExact(p);
assert.equal(r.ok && r.zStat > 5 && r.pValue < 1e-6, true);
assert.equal(parseCochranArmitageText("0 1 2\n1 2 3").ok, false);
console.log("ok   cochran-armitage-exact tests passed");
