/// <reference types="node" />
import assert from "node:assert/strict";
import { computeManovaPower, computeManovaWilksPillai, parseEigenvaluesText } from "../src/stats/column/multivariate-power-manova";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("MANOVA Wilks/Pillai/Hotelling/Roy & Rao F + Patnaik power", () => {
  const e = parseEigenvaluesText("0.45, 0.12");
  assert.ok(e.ok);
  const m = computeManovaWilksPillai({ eigenvalues: e.eigenvalues, pOutcomes: 3, gGroups: 3, totalN: 60 });
  assert.ok(m.ok);
  assert.ok(m.wilksLambda > 0 && m.wilksLambda < 1);
  assert.ok(m.pillaiTrace > 0 && m.hotellingLawley === 0.45 + 0.12 && m.royMaxRoot === 0.45);
  assert.ok(m.raoF > 3 && m.pValue < 0.01);

  const pwr = computeManovaPower({ pOutcomes: 3, gGroups: 3, pillaiV: 0.35, nPerGroup: 20 });
  assert.ok(pwr.ok && pwr.power > 0.7 && pwr.nPerGroup80 !== null && pwr.nPerGroup80 >= 5);
  assert.equal(computeManovaPower({ pOutcomes: 3, gGroups: 3, pillaiV: 2.5, nPerGroup: 20 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
