import assert from "node:assert/strict";
import { computeGlucoseLactateFlux, parseFluxText } from "../src/stats/column/glucose-lactate-flux";
const r = computeGlucoseLactateFlux({ rows: [{ glucoseConsumedMm: 5, lactateProducedMm: 8 }] });
assert.ok(r.ok && Math.abs(r.meanYield - 1.6) < 1e-12 && Math.abs(r.pctTheoreticalMax - 80) < 1e-9);
const p = parseFluxText("glucose,lactate\n5,8");
assert.ok(p.ok && p.rows.length === 1);
assert.ok(!parseFluxText("NaN,8").ok);
assert.ok(!computeGlucoseLactateFlux({ rows: [{ glucoseConsumedMm: 0, lactateProducedMm: 8 }] }).ok);
console.log("1/1 glucose-lactate-flux tests passed.");
