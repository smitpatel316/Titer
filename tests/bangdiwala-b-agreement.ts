import assert from "node:assert/strict";
import { computeBangdiwalaB, parseBangdiwalaText } from "../src/stats/column/bangdiwala-b-agreement";
assert.equal(parseBangdiwalaText("18 2 2 18").ok, true);
const r = computeBangdiwalaB({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.bangdiwalaB - 0.81) < 1e-12);
assert.equal(computeBangdiwalaB({ a: 0, b: 10, c: 0, d: 0 }).ok, false);
console.log("ok   bangdiwala-b-agreement tests passed");
