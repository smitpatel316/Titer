// Sweep198 audit (Batches 191-208) + CodeRabbit #982 remainder:
// extreme-scale per-sample normalisation, count-ratio scaling,
// spread-max/hypot on large arrays, Patten overflow.
import assert from "node:assert/strict";
import { computeKulczynskiSimilarity } from "../../src/stats/column/kulczynski-similarity-calc";
import { computeSorensenDiceOverlap } from "../../src/stats/column/sorensen-dice-overlap";
import { computeKulczynskiDist } from "../../src/stats/column/kulczynski-dist-calc";
import { computePiankaOverlap } from "../../src/stats/column/pianka-niche-overlap";
import { computeWilliamsBeta } from "../../src/stats/column/williams-beta-turn";
import { computeChordDistance } from "../../src/stats/column/chord-distance-calc";
import { computePattenEvenness } from "../../src/stats/column/patten-evenness-calc";
import { computeRogersTanimoto } from "../../src/stats/column/rogers-tanimoto-sim";
import { computeSokalMichener } from "../../src/stats/column/sokal-michener-sim";
import { computeBubSim } from "../../src/stats/column/baroni-urbani-buser";
import { computeYuleQ } from "../../src/stats/column/yule-q-association";
import { computeCaspofunginAdultDose } from "../../src/lib/caspofungin-pk-dosing-calc";
import { computeDoxyRegimen } from "../../src/lib/doxycycline-pk-dosing-calc";
let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const near = (a: number, b: number, eps = 1e-9) => Math.abs(a - b) < eps;

check("kulczynski similarity extreme disparate scales (CR982)", () => {
  const r = computeKulczynskiSimilarity({ sampleA: [1e308, 0], sampleB: [1e-20, 0] });
  assert.ok(r.ok && near(r.quantKulc, 0.5, 1e-12) && r.binaryKulc === 1);
});
check("sorensen dice extreme disparate scales (CR982)", () => {
  const r = computeSorensenDiceOverlap({ sampleA: [1e-300, 0], sampleB: [1e100, 0] });
  assert.ok(r.ok && r.quantDice === 0 && r.binaryDice === 1);
  const same = computeSorensenDiceOverlap({ sampleA: [3, 1], sampleB: [3, 1] });
  assert.ok(same.ok && near(same.quantDice, 1, 1e-12));
  const half = computeSorensenDiceOverlap({ sampleA: [2, 0], sampleB: [1, 1] });
  assert.ok(half.ok && near(half.quantDice, 0.5, 1e-12));
});
check("kulczynski dist extreme disparate scales", () => {
  const r = computeKulczynskiDist({ groupA: [1e308, 0], groupB: [1e-20, 0] });
  assert.ok(r.ok && near(r.kulczynskiSim, 0.5, 1e-12));
});
check("pianka identical huge vectors", () => {
  const r = computePiankaOverlap({ groupA: [1e308, 1e308], groupB: [1e308, 1e308] });
  assert.ok(r.ok && near(r.overlapOjk, 1, 1e-12));
});
check("williams + chord large arrays do not throw", () => {
  const w = computeWilliamsBeta({ gamma: 10, siteAlphas: Array(150_000).fill(5) });
  assert.ok(w.ok && near(w.betaMinus3, 0.5, 1e-12));
  const big = Array(150_000).fill(1);
  const c = computeChordDistance({ groupA: big, groupB: big });
  assert.ok(c.ok && near(c.cosineSim, 1, 1e-9) && c.chordDist < 1e-6);
});
check("patten equal huge counts evenness 1; normal case unchanged", () => {
  const r = computePattenEvenness({ counts: [1e308, 1e308] });
  assert.ok(r.ok && near(r.evenness, 1, 1e-9));
  const n = computePattenEvenness({ counts: [10, 5, 1] });
  assert.ok(n.ok && n.evenness > 0 && n.evenness < 1);
});
check("count ratios at 1e308 scale", () => {
  const rt = computeRogersTanimoto({ a: 1e308, b: 0, c: 0, d: 1e308 });
  assert.ok(rt.ok && rt.rtSim === 1);
  const sm = computeSokalMichener({ a: 1e308, b: 0, c: 0, d: 1e308 });
  assert.ok(sm.ok && sm.smSim === 1 && sm.hammingDist === 0);
  const bub = computeBubSim({ a: 1e308, b: 0, c: 0, d: 1e308 });
  assert.ok(bub.ok && near(bub.bubSim, 1, 1e-12));
  const yq = computeYuleQ({ a: 1e308, b: 0, c: 0, d: 1e308 });
  assert.ok(yq.ok && yq.yuleQ === 1);
});
check("caspofungin note names EU SmPC / rifampin separately (CR982)", () => {
  const r = computeCaspofunginAdultDose({ childPugh: "A" });
  assert.ok(r.ok);
  const text = JSON.stringify(r.tableData.rows);
  assert.ok(text.includes("EU SmPC") && text.includes("Rifampin (US label)") && text.includes("Consider"));
});
check("doxy adult regimen needs no weight (CR982)", () => {
  const r = computeDoxyRegimen({ indication: "adult" });
  assert.ok(r.ok && r.perDoseMg === 100);
});
console.log(`sweep198 audit-fixes: ${passed} checks passed`);
