/// <reference types="node" />
import assert from "node:assert/strict";
import { computeChipFoldEnrichment, computeChipPercentInput, computeChipSpikeinScale } from "../src/lib/chromatin-chip-enrichment-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("ChIP-qPCR % Input, fold enrichment over IgG & ChIP-Rx spike-in", () => {
  const pct = computeChipPercentInput({ ctIp: 24, ctInput: 22, inputFractionPct: 1, efficiency: 2 });
  // adjustedInputCt = 22 - log2(100), so %input = 100 * 2^(22 - log2(100) - 24) = 1 * 2^-2 = 0.25%
  assert.ok(pct.ok && Math.abs(pct.percentInput - 0.25) < 1e-12);
  const fe = computeChipFoldEnrichment({ ctIp: 24, ctIgg: 29, efficiency: 2 });
  assert.ok(fe.ok && Math.abs(fe.foldEnrichment - 32) < 1e-12 && Math.abs(fe.log2Fold - 5) < 1e-12);
  const sp = computeChipSpikeinScale({ spikeReadsSample: 500000, spikeReadsRef: 1000000, targetSignal: 100 });
  assert.ok(sp.ok && sp.rrpmFactor === 2 && sp.normalizedSignal === 200);
});

console.log(`\n${passed}/${passed} checks passed.`);
