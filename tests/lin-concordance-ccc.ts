import assert from "node:assert/strict";
import { computeLinConcordanceCcc, parsePairedXyText } from "../src/stats/xy/lin-concordance-ccc";

const p = parsePairedXyText("ref,test\n10,10.2\n15,14.8\n20,20.5\n25,24.9\n30,30.4\n35,34.7");
assert.ok(p.ok);
const r = computeLinConcordanceCcc({ x: p.x, y: p.y });
assert.ok(r.ok && r.ccc > 0.99 && r.cbAccuracy > 0.999);
assert.ok(!parsePairedXyText("NaN,1\n2,3\n4,5").ok);
console.log("1/1 lin-concordance-ccc tests passed.");