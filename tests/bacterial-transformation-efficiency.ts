import assert from "node:assert/strict";
import { computeBacterialTransformationEfficiency, parseTransformText } from "../src/stats/column/bacterial-transformation-efficiency";
const r = computeBacterialTransformationEfficiency({ rows: [{ colonies: 200, dnaUg: 0.0001, platedFraction: 0.1 }] });
assert.ok(r.ok && Math.abs(r.meanCfuPerUg - 2e7) < 1);
const p = parseTransformText("colonies,dna ug,fraction\n200,0.0001,0.1");
assert.ok(p.ok && p.rows.length === 1);
assert.ok(!parseTransformText("NaN,0.1,0.1").ok);
assert.ok(!computeBacterialTransformationEfficiency({ rows: [{ colonies: 10, dnaUg: 0, platedFraction: 0.1 }] }).ok);
console.log("1/1 bacterial-transformation-efficiency tests passed.");
