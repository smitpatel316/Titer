import assert from "node:assert/strict";
import { computeSpriBeadRatio, computeSpriPegNaclFinal, computeSpriEthanolWash } from "../src/lib/spri-bead-cleanup-calc";

const r = computeSpriBeadRatio({ sampleVolUl: 50, ratio: 0.8 });
assert.ok(r.ok && r.beadVolUl === 40 && r.totalVolUl === 90);
const b = computeSpriPegNaclFinal({ ratio: 1 });
assert.ok(b.ok && b.pegFinalPct === 10 && b.naclFinalM === 1.25);
const w = computeSpriEthanolWash({ washVolUl: 200, ethanolPct: 80, washes: 2 });
assert.ok(w.ok && w.ethanolVolUl === 320 && w.waterVolUl === 80);
assert.ok(!computeSpriBeadRatio({ sampleVolUl: 50, ratio: 0 }).ok);
console.log("1/1 spri-bead-cleanup-calc tests passed.");
