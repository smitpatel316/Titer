/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDscCooperativity, computeGibbsStability, computeLigandDtmKd } from "../src/lib/biocalorimetry-dsc-tm-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("DSC van't Hoff ratio, Gibbs-Helmholtz stability & Brandts-Lin ΔTm→Kd", () => {
  const dsc = computeDscCooperativity({ tmC: 65, deltaHCalKcalMol: 100, cpMaxKcalMolK: 11 });
  assert.ok(dsc.ok);
  assert.ok(dsc.ratioVhToCal > 0.85 && dsc.ratioVhToCal < 1.15);
  assert.equal(dsc.interpretation, "Two-state monomer (≈1)");

  const gh = computeGibbsStability({ tmC: 65, deltaHmKcalMol: 100, deltaCpKcalMolK: 1.5, evalTempC: 25 });
  assert.ok(gh.ok);
  assert.ok(gh.deltaGMax > 0 && gh.deltaGAtEval > 0);
  assert.ok(gh.tMaxStabilityC < 65);
  assert.ok(gh.tColdC !== null && gh.tColdC < gh.tMaxStabilityC);

  const lig = computeLigandDtmKd({ tm0C: 65, tmLigC: 70, deltaHuKcalMol: 100, freeLigandM: 1e-5 });
  assert.ok(lig.ok && lig.kdAtTmM > 0 && lig.kdAtTmM < 1e-5);
  assert.equal(computeLigandDtmKd({ tm0C: 65, tmLigC: 60, deltaHuKcalMol: 100, freeLigandM: 1e-5 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
