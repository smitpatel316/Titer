import assert from "node:assert/strict";
import { computeDurbinBibdRank, parseDurbinBibdText } from "../src/stats/grouped/durbin-bibd-rank";

const raw = "block,trt,value\nB1,A,2\nB1,B,5\nB1,C,8\nB2,A,3\nB2,B,6\nB2,D,9\nB3,A,1\nB3,C,7\nB3,D,10\nB4,B,4\nB4,C,6\nB4,D,11";
const p = parseDurbinBibdText(raw);
assert.ok(p.ok);
const r = computeDurbinBibdRank({ observations: p.observations });
assert.ok(r.ok);
assert.equal(r.t, 4);
assert.equal(r.b, 4);
assert.equal(r.lambda, 2);
assert.ok(r.t1ChiSq > 5 && r.pChiSq < 0.15);
assert.ok(!parseDurbinBibdText("block,trt,value\nNaN,A,1\nB1,B,2\nB1,C,3\nB2,A,1\nB2,B,2\nB2,C,3").ok);
console.log("1/1 durbin-bibd-rank tests passed.");