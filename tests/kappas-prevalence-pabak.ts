import assert from "node:assert/strict";
import { computeKappasPrevalencePabak } from "../src/stats/contingency/kappas-prevalence-pabak";

const r = computeKappasPrevalencePabak({ a: 85, b: 5, c: 4, d: 6 });
assert.ok(r.ok);
assert.ok(Math.abs(r.observedAgree - 0.91) < 1e-6);
assert.ok(Math.abs(r.pabak - 0.82) < 1e-6);
assert.ok(Math.abs(r.prevalenceIndex - 0.79) < 1e-6);
assert.ok(Math.abs(r.biasIndex - 0.01) < 1e-6);
assert.ok(r.kappa < r.pabak);
assert.ok(!computeKappasPrevalencePabak({ a: -1, b: 5, c: 4, d: 6 }).ok);
console.log("1/1 kappas-prevalence-pabak tests passed.");
