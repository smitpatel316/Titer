/// <reference types="node" />
import assert from "node:assert/strict";
import { computeAffinityKoff, computeAvidityCeff, computeFormatValency } from "../src/lib/antibody-engineering-scfv-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("IgG format valency, bivalent avidity enhancement, and k_off residence time", () => {
  const fv = computeFormatValency({ format: "IgG", concMgMl: 1.5 });
  assert.ok(fv.ok);
  assert.ok(Math.abs(fv.molarityUm - 10) < 1e-12);
  assert.ok(Math.abs(fv.paratopeUm - 20) < 1e-12);

  const av = computeAvidityCeff({ kdMonoM: 1e-7, cEffM: 1e-4 });
  assert.ok(av.ok);
  assert.ok(Math.abs(av.enhancementBeta - 1000) < 1e-9);
  assert.ok(av.ddgAvidityKcalMol < 0);

  const kin = computeAffinityKoff({ kOnM1S1: 1e6, kOffS1: 1e-3 });
  assert.ok(kin.ok);
  assert.ok(Math.abs(kin.kdM - 1e-9) < 1e-18);
  assert.ok(Math.abs(kin.pKd - 9) < 1e-12);
  assert.ok(Math.abs(kin.residenceTimeS - 1000) < 1e-9);
  assert.equal(computeFormatValency({ format: "unknown", concMgMl: 1 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
