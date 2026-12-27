import assert from "node:assert/strict";
import {
  computeBrothMicrodilution,
  computeFiciSynergy,
  computeMbcMicRatio,
} from "../src/lib/antimicrobial-mic-fic";

// Check 1: FICI synergy (0.5) & antagonism (>4)
const syn = computeFiciSynergy({ micAAlone: 16, micACombo: 4, micBAlone: 8, micBCombo: 2 });
assert.equal(syn.ok, true);
assert.ok(Math.abs(syn.fici - 0.5) < 1e-9);
assert.equal(syn.classification, "Synergy");

const ant = computeFiciSynergy({ micAAlone: 4, micACombo: 12, micBAlone: 4, micBCombo: 8 });
assert.equal(ant.ok, true);
assert.equal(ant.classification, "Antagonism");

// Check 2: MBC/MIC bactericidal vs bacteriostatic
const bc = computeMbcMicRatio({ micUgMl: 2, mbcUgMl: 4 });
assert.equal(bc.ok, true);
assert.equal(bc.activity, "Bactericidal (≤4×)");
const bs = computeMbcMicRatio({ micUgMl: 2, mbcUgMl: 16 });
assert.equal(bs.ok, true);
assert.equal(bs.activity, "Bacteriostatic (>4×)");

// Check 3: 2-fold broth dilution series & guards
const br = computeBrothMicrodilution({ topConcUgMl: 64, steps: 8, finalWellVolUl: 100, replicates: 3 });
assert.equal(br.ok, true);
assert.equal(br.workingStock2xUgMl, 128);
assert.equal(br.wells[7].concUgMl, 0.5);

assert.equal(computeFiciSynergy({ micAAlone: 0, micACombo: 4, micBAlone: 8, micBCombo: 2 }).ok, false);
assert.equal(computeMbcMicRatio({ micUgMl: 4, mbcUgMl: 2 }).ok, false);

console.log("antimicrobial-mic-fic: 3/3 checks passed");
