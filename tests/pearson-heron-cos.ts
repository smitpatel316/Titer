import assert from "node:assert/strict";
import { computePearsonHeronCos, parsePearsonHeronText } from "../src/stats/column/pearson-heron-cos";
assert.equal(parsePearsonHeronText("18 2 2 18").ok, true);
const r = computePearsonHeronCos({ a: 18, b: 2, c: 2, d: 18 });
assert.equal(r.ok, true); assert.ok(Math.abs(r.qCos - Math.cos(0.1 * Math.PI)) < 1e-12);
assert.equal(computePearsonHeronCos({ a: 10, b: 0, c: 0, d: 0 }).ok, false);
console.log("ok   pearson-heron-cos tests passed");
