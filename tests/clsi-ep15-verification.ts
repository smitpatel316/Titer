import assert from "node:assert/strict";
import { computeClsiEp15Verification } from "../src/stats/column/clsi-ep15-verification";

const r = computeClsiEp15Verification({ sRObs: 1.8, sRClaim: 1.6, sWlObs: 2.4, sWlClaim: 2.2 });
assert.ok(r.ok && r.uvlR > 1.6 && r.uvlWl > 2.2 && r.overallPass);
assert.ok(!computeClsiEp15Verification({ sRObs: -1, sRClaim: 1.6, sWlObs: 2.4, sWlClaim: 2.2 }).ok);
console.log("1/1 clsi-ep15-verification tests passed.");
