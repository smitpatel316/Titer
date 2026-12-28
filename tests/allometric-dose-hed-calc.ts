/// <reference types="node" />
import assert from "node:assert/strict";
import { computeFdaHedMrsd, computeHumanBsaDose, computeMabelStartingDose } from "../src/lib/allometric-dose-hed-calc";
let p = 0; const c = (n: string, f: () => void) => { f(); console.log(`ok   ${n}`); p++; };
c("FDA 2005 HED/MRSD scaling for rat", () => {
  const r = computeFdaHedMrsd({ species: "rat", noaelMgKg: 37, safetyFactor: 10, humanWeightKg: 60 });
  assert.ok(r.ok && Math.abs(r.hedMgKg - 6) < 1e-9 && Math.abs(r.mrsdTotalMg - 36) < 1e-9);
  assert.ok(!computeFdaHedMrsd({ species: "unicorn" as "rat", noaelMgKg: 10 }).ok);
});
c("Mosteller/Du Bois BSA and MABEL dose", () => {
  const b = computeHumanBsaDose({ heightCm: 180, weightKg: 80, doseMgPerM2: 100 });
  assert.ok(b.ok && Math.abs(b.bsaMosteller - 2.0) < 1e-9 && Math.abs(b.totalDoseMg - 200) < 1e-9);
  const m = computeMabelStartingDose({ kdNm: 1, targetOccupancyPct: 50, vdL: 4, mwKda: 150 });
  assert.ok(m.ok && Math.abs(m.targetConcNm - 1) < 1e-9 && Math.abs(m.mabelMg - 0.6) < 1e-9);
});
console.log(`\n${p}/${p} checks passed.`);
