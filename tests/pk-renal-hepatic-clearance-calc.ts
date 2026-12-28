/// <reference types="node" />
import assert from "node:assert/strict";
import { computeHepaticWellStirred, computeOralBioavailability, computeRenalSecretion } from "../src/lib/pk-renal-hepatic-clearance-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Well-stirred hepatic clearance exact identity & oral F/DDI", () => {
  const h = computeHepaticWellStirred({ qhMlMin: 1500, fuPlasma: 0.1, clIntMlMin: 15000, rbToP: 1 });
  assert.ok(h.ok);
  assert.ok(Math.abs(h.clH - 750) < 1e-12);
  assert.ok(Math.abs(h.eh - 0.5) < 1e-12);
  assert.ok(Math.abs(h.fh - 0.5) < 1e-12);
  assert.equal(h.classification, "Intermediate (0.3-0.7)");

  const o = computeOralBioavailability({ fa: 0.8, fg: 0.5, fh: 0.5, doseMg: 100, clSysLPerH: 20, fmCyp: 0.8, inhibitionFold: 4 });
  assert.ok(o.ok);
  assert.ok(Math.abs(o.fTotal - 0.2) < 1e-12);
  assert.ok(Math.abs(o.clOverF - 100) < 1e-12);
  assert.ok(Math.abs(o.aucr - 2.5) < 1e-12);
});

check("Renal secretion vs reabsorption & guards", () => {
  const sec = computeRenalSecretion({ clRenalMlMin: 30, fuPlasma: 0.1, gfrMlMin: 120 });
  assert.ok(sec.ok && sec.clearanceRatio === 2.5 && sec.mechanism === "Net active secretion");
  const reab = computeRenalSecretion({ clRenalMlMin: 6, fuPlasma: 0.1, gfrMlMin: 120 });
  assert.ok(reab.ok && reab.clearanceRatio === 0.5 && reab.reabsorptionPct === 50 && reab.mechanism === "Net tubular reabsorption");
  assert.equal(computeHepaticWellStirred({ fuPlasma: 1.2, clIntMlMin: 100 }).ok, false);
  assert.equal(computeOralBioavailability({ fa: 0, fg: 1, fh: 1, doseMg: 10, clSysLPerH: 1 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
