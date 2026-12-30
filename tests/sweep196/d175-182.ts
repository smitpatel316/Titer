// Sweep 196 Lane D pins: Batches 175-182 (code-reading audit, pins UNRUN).
// Scale-overflow fabrication in diversity/distance engines, dialog wiring
// (doxy peds weight, clinda/TMP selectors), MeDIP adapter label, metro
// hepatic reduction text, caspofungin >80 kg note.
import assert from "node:assert/strict";
import { computeTsallisDivergenceDiscrete } from "../../src/stats/column/tsallis-divergence-discrete";
import { computeBergerParkerDominance } from "../../src/stats/column/berger-parker-dominance";
import { computeCanberraDistance } from "../../src/stats/column/canberra-distance-calc";
import { computePielouEvenness } from "../../src/stats/column/pielou-evenness-calc";
import { computeGiniSimpson } from "../../src/stats/column/gini-simpson-index";
import { computeSimpsonEvenness } from "../../src/stats/column/simpson-evenness-calc";
import { computeHeipEvenness } from "../../src/stats/column/heip-evenness-calc";
import { computeSorensenDiceOverlap } from "../../src/stats/column/sorensen-dice-overlap";
import { computeKulczynskiSimilarity } from "../../src/stats/column/kulczynski-similarity-calc";
import { computeManhattanDistance } from "../../src/stats/column/manhattan-distance-calc";
import { computeDripGcSkew } from "../../src/lib/drip-seq-rloop-calc";
import { computeMedipAdapterMolar } from "../../src/lib/medip-seq-ip-calc";
import { computeMetroRegimen } from "../../src/lib/metronidazole-pk-dosing-calc";
import { computeCaspofunginAdultDose } from "../../src/lib/caspofungin-pk-dosing-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;

check("Tsallis: 1e308 weights do not fabricate Dq=0 / Dq=2", () => {
  const r = computeTsallisDivergenceDiscrete({ distP: [1e308, 1e308], distQ: [1e308, 5e307], q: 1.5 });
  assert.ok(r.ok && r.dqForward > 0);
  const small = computeTsallisDivergenceDiscrete({ distP: [1, 1], distQ: [1, 0.5], q: 1.5 });
  assert.ok(small.ok && r.ok && near(r.dqForward, small.dqForward));
  const q05 = computeTsallisDivergenceDiscrete({ distP: [1e308, 1e308], distQ: [1e308, 1e308], q: 0.5 });
  assert.ok(q05.ok && near(q05.dqForward, 0));
});

check("Berger-Parker/Pielou/Gini/Simpson/Heip: huge equal weights", () => {
  const bp = computeBergerParkerDominance({ counts: [1e308, 1e308] });
  assert.ok(bp.ok && near(bp.dominance, 0.5) && near(bp.reciprocal, 2));
  const pi = computePielouEvenness({ counts: [1e308, 1e308] });
  assert.ok(pi.ok && near(pi.evennessJ, 1));
  const gs = computeGiniSimpson({ counts: [1e308, 1e308] });
  assert.ok(gs.ok && near(gs.giniSimpson, 0.5) && near(gs.inverseSimpson, 2));
  const se = computeSimpsonEvenness({ counts: [1e308, 1e308] });
  assert.ok(se.ok && near(se.evenness, 1));
  const he = computeHeipEvenness({ counts: [1e308, 1e308] });
  assert.ok(he.ok && near(he.heip, 1) && near(he.buzasGibson, 1));
});

check("Canberra term at 1e308 scale is 0.5, not 0", () => {
  const r = computeCanberraDistance({ vecA: [1.5e308, 0], vecB: [5e307, 0] });
  assert.ok(r.ok && near(r.canberra, 0.5));
});

check("Sorensen/Kulczynski/Manhattan normalized at overflow scale", () => {
  const sd = computeSorensenDiceOverlap({ sampleA: [1e308, 1e308, 1], sampleB: [1e308, 0, 1] });
  assert.ok(sd.ok && near(sd.quantDice, 2 / 3));
  const ku = computeKulczynskiSimilarity({ sampleA: [1e308, 1e308, 1], sampleB: [1e308, 0, 1] });
  assert.ok(ku.ok && near(ku.quantKulc, 0.75));
  const ma = computeManhattanDistance({ vecA: [1e308, 1e308], vecB: [1e308, 0] });
  assert.ok(ma.ok && near(ma.normalized, 1 / 3));
});

check("DRIP GC-skew overflow scale", () => {
  const r = computeDripGcSkew({ gCount: 1.7e308, cCount: 1e308 });
  assert.ok(r.ok && near(r.gcSkew, 0.7 / 2.7));
});

check("MeDIP adapter label follows molarRatio", () => {
  const r = computeMedipAdapterMolar({ dnaNg: 100, molarRatio: 5 });
  assert.ok(r.ok && String(r.tableData.rows[1][0]).includes("5×"));
});

check("Metro hepatic-C text states 33% daily reduction", () => {
  const r = computeMetroRegimen({ indication: "hepatic-c" });
  assert.ok(r.ok && String(r.tableData.rows[0][1]).includes("33%"));
});

check("Caspofungin adult table notes >80 kg maint", () => {
  const r = computeCaspofunginAdultDose({ childPugh: "A" });
  assert.ok(r.ok && JSON.stringify(r.tableData.rows).includes(">80 kg"));
});

console.log(`sweep196 d175-182 pins: ${passed} checks (UNRUN at authoring)`);
