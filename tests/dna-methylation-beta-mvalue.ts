import assert from "node:assert/strict";
import { computeMethylationBetaM, parseMethylationText, betaToM } from "../src/stats/column/dna-methylation-beta-mvalue";
assert.ok(Math.abs(betaToM(0.8) - 2) < 1e-12 && Math.abs(betaToM(0.2) + 2) < 1e-12);
const r = computeMethylationBetaM({ sites: [
  { caseBeta: 0.8, controlBeta: 0.2 }, { caseBeta: 0.75, controlBeta: 0.25 },
  { caseBeta: 0.3, controlBeta: 0.32 }, { caseBeta: 0.1, controlBeta: 0.6 }] });
assert.ok(r.ok && r.hyper === 2 && r.hypo === 1);
assert.ok(r.ok && Math.abs(r.meanDeltaBeta - 0.145) < 1e-12);
const p = parseMethylationText("case,control\n0.8,0.2\n0.7,0.3\n0.4,0.4");
assert.ok(p.ok && p.sites.length === 3);
assert.ok(!computeMethylationBetaM({ sites: [{ caseBeta: 1.2, controlBeta: 0.2 }, { caseBeta: 0.5, controlBeta: 0.5 }, { caseBeta: 0.5, controlBeta: 0.5 }] }).ok);
console.log("1/1 dna-methylation-beta-mvalue tests passed.");
