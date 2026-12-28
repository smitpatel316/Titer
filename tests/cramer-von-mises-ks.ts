import assert from "node:assert/strict";
import { computeCramerVonMisesKs, parseTwoSampleListsText } from "../src/stats/column/cramer-von-mises-ks";

const p = parseTwoSampleListsText("A: 1.1, 1.4, 1.9, 2.1, 2.4, 2.8\nB: 2.3, 2.7, 3.1, 3.6, 4.0, 4.5");
assert.ok(p.ok);
const r = computeCramerVonMisesKs({ a: p.a, b: p.b });
assert.ok(r.ok && r.cvmT > 0.3 && r.kuiperV > 0.5 && r.cvmP < 0.3);
assert.ok(!parseTwoSampleListsText("A: NaN, 1, 2\nB: 3, 4, 5").ok);
console.log("1/1 cramer-von-mises-ks tests passed.");