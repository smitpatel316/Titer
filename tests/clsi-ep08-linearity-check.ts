import assert from "node:assert/strict";
import { computeClsiEp08LinearityCheck, parseEp08PairsText } from "../src/stats/column/clsi-ep08-linearity-check";
const p = parseEp08PairsText("10 20.1\n20 40.0\n40 79.8\n80 160.2"); assert.equal(p.ok, true);
const r = computeClsiEp08LinearityCheck(p); assert.equal(r.ok && r.verdict === "Pass", true);
assert.equal(computeClsiEp08LinearityCheck({ pairs: [{ x: 1, y: 1 }, { x: 2, y: 4 }, { x: 3, y: 9 }, { x: 4, y: 16 }] }).ok, true);
console.log("ok   clsi-ep08-linearity-check tests passed");
