import assert from "node:assert/strict";
import { computeFitQualityFq, computeLeBeSeiMetrics, computeLleLipeLelp } from "../src/lib/ligand-efficiency-metrics-calc";

const m = computeLeBeSeiMetrics({ pIc50: 7.5, heavyAtoms: 25, mwDa: 350, tpsaA2: 75 });
assert.ok(m.ok && Math.abs(m.le - 0.411) < 1e-3 && m.sei === 10);
const l = computeLleLipeLelp({ pIc50: 7.5, clogP: 2.5, heavyAtoms: 25 });
assert.ok(l.ok && Math.abs(l.lle - 5) < 1e-6);
const f = computeFitQualityFq({ pIc50: 7.5, heavyAtoms: 25 });
assert.ok(f.ok && f.fq > 0.8 && f.fq < 1.3);
assert.ok(!computeLeBeSeiMetrics({ pIc50: -1, heavyAtoms: 25, mwDa: 350, tpsaA2: 75 }).ok);
console.log("1/1 ligand-efficiency-metrics-calc tests passed.");
