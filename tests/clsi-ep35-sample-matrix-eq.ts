import assert from "node:assert/strict";
import { computeClsiEp35SampleMatrixEq, parseEp35PairsText } from "../src/stats/xy/clsi-ep35-sample-matrix-eq";

const p = parseEp35PairsText("101 100\n99 100\n100.5 100\n99.5 100\n100 100");
assert.ok(p.ok && p.pairs.length === 5);
const r = computeClsiEp35SampleMatrixEq({ pairs: p.pairs, allowablePct: 5 });
assert.ok(r.ok && r.pointPass && r.ciPass && Math.abs(r.meanBiasPct) < 1e-6);
assert.ok(!parseEp35PairsText("100 100\n101 100\n99 100").ok);
assert.ok(!parseEp35PairsText("NaN 100\n100 100\n100 100\n100 100\n100 100").ok);
console.log("1/1 clsi-ep35-sample-matrix-eq tests passed.");
