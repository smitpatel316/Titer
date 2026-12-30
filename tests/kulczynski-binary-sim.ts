import assert from "node:assert/strict";
import { computeKulczynskiBinary, parseKulczynskiBinaryText } from "../src/stats/column/kulczynski-binary-sim";
assert.equal(parseKulczynskiBinaryText("12 4 8").ok, true);
const r = computeKulczynskiBinary({ a: 12, b: 4, c: 8 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.k2Sim - 0.675) < 1e-12); assert.ok(Math.abs(r.k2Dist - 0.325) < 1e-12);
assert.equal(computeKulczynskiBinary({ a: 0, b: 0, c: 4 }).ok, false);
console.log("ok   kulczynski-binary-sim tests passed");
