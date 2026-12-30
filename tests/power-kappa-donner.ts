import assert from "node:assert/strict";
import { computePowerKappaDonner, parseStrictFinite } from "../src/stats/contingency/power-kappa-donner";

assert.equal(parseStrictFinite("0.4"), 0.4);
assert.equal(parseStrictFinite(" "), null);
const r = computePowerKappaDonner({ kappa0: 0.4, kappa1: 0.7, prevalence: 0.5, alpha: 0.05, power: 0.8 });
assert.ok(r.ok && r.nRequired === 64 && Math.abs(r.qNull - 0.84) < 1e-9 && Math.abs(r.qAlt - 0.51) < 1e-9);
const r2 = computePowerKappaDonner({ kappa0: 0.4, kappa1: 0.7, prevalence: 0.3, alpha: 0.05, power: 0.8 });
assert.ok(r2.ok && r2.nRequired === 76);
assert.ok(!computePowerKappaDonner({ kappa0: 0.7, kappa1: 0.5 }).ok);
assert.ok(!computePowerKappaDonner({ kappa0: 0.4, kappa1: 0.7, prevalence: 0 }).ok);
console.log("1/1 power-kappa-donner tests passed.");
