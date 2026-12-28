/// <reference types="node" />
import assert from "node:assert/strict";
import { computeMedianRatioSizeFactors, computeRnaSeqDepthTarget, computeTpmFpkmCpm, parseGeneCountsText } from "../src/lib/rna-seq-tpm-fpkm-calc";

let passed = 0;
const check = (n: string, fn: () => void) => { fn(); console.log(`ok   ${n}`); passed++; };

check("TPM sums to exactly 1e6 and handles gene length scaling", () => {
  const parsed = parseGeneCountsText("Gene,Counts,Length\nG1,1000,2000\nG2,500,1000\nG3,250,500");
  assert.ok(parsed.ok);
  const res = computeTpmFpkmCpm({ genes: parsed.genes });
  assert.ok(res.ok);
  const sumTpm = res.rows.reduce((a, r) => a + r.tpm, 0);
  assert.ok(Math.abs(sumTpm - 1e6) < 1e-6);
  assert.ok(Math.abs(res.rows[0].tpm - res.rows[1].tpm) < 1e-9);
  assert.ok(!parseGeneCountsText("NaN,100,1000").ok);
});

check("DESeq2 median-of-ratios size factors and sequencing depth CV", () => {
  const sf = computeMedianRatioSizeFactors({ pairs: [{ gene: "G1", countA: 100, countB: 200 }, { gene: "G2", countA: 50, countB: 100 }] });
  assert.ok(sf.ok && Math.abs(sf.sizeFactorB / sf.sizeFactorA - 2) < 1e-9);
  const dep = computeRnaSeqDepthTarget({ readsMillion: 20, mappedPct: 100, targetGeneTpm: 5 });
  assert.ok(dep.ok && Math.abs(dep.expectedTargetReads - 100) < 1e-9 && Math.abs(dep.poissonCvPct - 10) < 1e-9);
});

console.log(`\n${passed}/${passed} checks passed.`);
