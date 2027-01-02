import assert from "node:assert/strict";
import { computeKristofThreePart, parseKristofText } from "../src/stats/column/kristof-three-part-rel";
assert.equal(parseKristofText("4 4 4 45").ok, true);
const r = computeKristofThreePart({ c12: 4, c13: 4, c23: 4, varTotal: 45 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.kristofRel - 0.8) < 1e-12);
const rCong = computeKristofThreePart({ c12: 2, c13: 3, c23: 6, varTotal: 40 });
assert.equal(rCong.ok, true); assert.ok(Math.abs(rCong.kristofRel - 0.9) < 1e-12);
assert.equal(computeKristofThreePart({ c12: 0, c13: 4, c23: 4, varTotal: 45 }).ok, false);
console.log("ok   kristof-three-part-rel tests passed");
