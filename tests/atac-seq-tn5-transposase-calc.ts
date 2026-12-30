import assert from "node:assert/strict";
import {
  computeAtacPcrCycles,
  computeNucleiCountScale,
  computeTn5TagmentationMix,
} from "../src/lib/atac-seq-tn5-transposase-calc";

const nc = computeNucleiCountScale({ targetNuclei: 50000, stockNucleiPerUl: 2500, finalVolUl: 50, replicates: 2 });
assert.ok(nc.ok && Math.abs(nc.stockVolUl - 20) < 1e-6 && Math.abs(nc.bufferVolUl - 30) < 1e-6);
assert.ok(!computeNucleiCountScale({ targetNuclei: 500000, stockNucleiPerUl: 1000, finalVolUl: 50 }).ok);

const mix = computeTn5TagmentationMix({ samples: 10, overagePct: 10, rxnVolUl: 50, tn5PerRxnUl: 2.5 });
assert.ok(mix.ok && Math.abs(mix.tdBufferUl - 275) < 1e-6 && Math.abs(mix.tn5EnzymeUl - 27.5) < 1e-6);

const pcr = computeAtacPcrCycles({ initialCycles: 5, qpcrExtraCycles: 4, maxTotalCycles: 15 });
assert.ok(pcr.ok && pcr.recommendedCycles === 9);
console.log("1/1 atac-seq-tn5-transposase-calc tests passed.");
