/// <reference types="node" />
import assert from "node:assert/strict";
import { computeInnerFilter, computeQuantumYield, computeSternVolmer, parseSternVolmerText } from "../src/lib/spectroscopy-circular-fluo-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("Fluorescence quantum yield, Stern-Volmer & inner-filter correction", () => {
  const qy = computeQuantumYield({ phiRef: 0.54, areaSample: 1200, areaRef: 1000, absSample: 0.05, absRef: 0.05 });
  assert.ok(qy.ok && Math.abs(qy.phiSample - 0.648) < 1e-12 && qy.warnings.length === 0);

  const p = parseSternVolmerText("qM,f0OverF\n0,1.0\n0.01,1.5\n0.02,2.0\n0.03,2.5");
  assert.ok(p.ok);
  const sv = computeSternVolmer({ points: p.points, tau0Ns: 4 });
  assert.ok(sv.ok && Math.abs(sv.kSvM1 - 50) < 1e-9 && Math.abs(sv.r2 - 1) < 1e-12 && sv.staticFlag === true);

  const inf = computeInnerFilter({ fObs: 1000, aEx: 0.2, aEm: 0.2 });
  assert.ok(inf.ok && Math.abs(inf.correctionFactor - Math.pow(10, 0.2)) < 1e-12 && inf.warning === true);
});

console.log(`\n${passed}/${passed} checks passed.`);
