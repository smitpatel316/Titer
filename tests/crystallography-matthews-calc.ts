/// <reference types="node" />
import assert from "node:assert/strict";
import { computeBraggResolution, computeCryoEmGridDensity, computeMatthewsCoeff } from "../src/lib/crystallography-matthews-calc";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("Matthews V_M, Bragg d-spacing, and cryo-EM grid density", () => {
  const vm = computeMatthewsCoeff({ unitCellVolumeA3: 500000, zSymmetryOps: 4, mwDa: 50000, copiesInAsu: 1 });
  assert.ok(vm.ok && Math.abs(vm.vm - 2.5) < 1e-9 && vm.verdict === "Plausible");
  const br = computeBraggResolution({ wavelengthA: 1.5418, twoThetaDeg: 60 });
  assert.ok(br.ok && Math.abs(br.dSpacingA - 1.5418) < 1e-9);
  const cr = computeCryoEmGridDensity({ concMgMl: 1, mwKda: 500, iceThicknessNm: 50, fieldViewNm: 400 });
  assert.ok(cr.ok && Math.abs(cr.molarityUm - 2) < 1e-9 && cr.particlesPerFov > 5);
});
console.log(`\n${p}/${p} checks passed.`);
