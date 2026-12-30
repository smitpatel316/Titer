// Sweep197 inline audit (Batches 171-190, drain of sweep196 lanes):
// scale-normalisation in the sweep196 fixes used Math.max(...arr)
// spread over user-supplied arrays, which throws RangeError on large
// inputs (panel render path, no catch). All Batch 171-190 engines now
// reduce instead. Pin: 150k-element inputs compute, not throw.
import assert from "node:assert/strict";
import { computeSorensenDiceOverlap } from "../../src/stats/column/sorensen-dice-overlap";
import { computeKulczynskiSimilarity } from "../../src/stats/column/kulczynski-similarity-calc";
import { computeTsallisDivergenceDiscrete } from "../../src/stats/column/tsallis-divergence-discrete";
import { computeGiniSimpson } from "../../src/stats/column/gini-simpson-index";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("large arrays do not throw (no spread-max)", () => {
  const big = Array(150_000).fill(1);
  const sd = computeSorensenDiceOverlap({ sampleA: big, sampleB: big });
  assert.ok(sd.ok && Math.abs(sd.quantDice - 1) < 1e-12);
  const ku = computeKulczynskiSimilarity({ sampleA: big, sampleB: big });
  assert.ok(ku.ok && Math.abs(ku.quantKulc - 1) < 1e-12);
  const ts = computeTsallisDivergenceDiscrete({ distP: big, distQ: big });
  assert.ok(ts.ok && Math.abs(ts.dqForward) < 1e-9);
  const gs = computeGiniSimpson({ counts: big });
  assert.ok(gs.ok && gs.giniSimpson > 0.9999);
});

console.log(`sweep197 audit-fixes: ${passed} checks passed`);
