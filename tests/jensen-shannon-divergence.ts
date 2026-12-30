import assert from "node:assert/strict";
import { computeJensenShannonDivergence, parseJensenShannonText } from "../src/stats/column/jensen-shannon-divergence";
const p = parseJensenShannonText("10 20 30 40\n40 30 20 10");
assert.equal(p.ok, true);
const r = computeJensenShannonDivergence(p);
assert.equal(r.ok, true);
assert.ok(r.jsdBits > 0 && r.jsdBits < 1 && Math.abs(r.jsDistance - Math.sqrt(r.jsdBits)) < 1e-12);
assert.equal(computeJensenShannonDivergence({ distP: [0, 0], distQ: [1, 1] }).ok, false);
console.log("ok   jensen-shannon-divergence tests passed");
