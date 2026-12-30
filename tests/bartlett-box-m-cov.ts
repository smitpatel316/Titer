import assert from "node:assert/strict";
import { computeBartlettBoxMCov, parseGroupedMatrixText } from "../src/stats/multiple/bartlett-box-m-cov";

const p = parseGroupedMatrixText("grp,x1,x2\nA,1,2.1\nA,2.1,3.9\nA,3,6.2\nA,4.2,7.8\nA,2.5,5\nB,1.2,2.4\nB,2,4.2\nB,3.1,5.9\nB,4,8.1\nB,2.8,5.5");
assert.ok(p.ok);
const r = computeBartlettBoxMCov({ groups: p.groups });
assert.ok(r.ok && r.df === 3 && r.pValue > 0.05);
assert.ok(!parseGroupedMatrixText("grp,x1,x2\nNaN,1,2\nA,2,3\nA,3,4\nB,1,2\nB,2,3\nB,3,4").ok);
console.log("1/1 bartlett-box-m-cov tests passed.");
