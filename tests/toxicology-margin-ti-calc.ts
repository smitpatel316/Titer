/// <reference types="node" />
import assert from "node:assert/strict";
import { computeExposureMos, computeHergSafetyMargin, computeTiCsf } from "../src/lib/toxicology-margin-ti-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Toxicology TI/CSF, exposure MoS & hERG Redfern safety margin", () => {
  const ti = computeTiCsf({ td50: 100, ed50: 10, td01: 40, ed99: 20 });
  assert.ok(ti.ok && ti.therapeuticIndex === 10 && ti.certainSafetyFactor === 2);
  const mos = computeExposureMos({ noaelCmax: 100, clinicalCmax: 20, noaelAuc: 500, clinicalAuc: 50 });
  assert.ok(mos.ok && mos.limitingMos === 5);
  const h = computeHergSafetyMargin({ hergIc50Nm: 3000, totalCmaxNm: 500, fuPlasma: 0.1 });
  assert.ok(h.ok && h.freeCmaxNm === 50 && h.safetyMargin === 60 && h.redfernStatus === "Adequate (≥30×)");
  assert.equal(computeHergSafetyMargin({ hergIc50Nm: 3000, totalCmaxNm: 500, fuPlasma: 0 }).ok, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
