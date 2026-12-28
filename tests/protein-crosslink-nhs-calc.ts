/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDolSpectro, computeHydrolysisHalfLife, computeMolarExcessRxn } from "../src/lib/protein-crosslink-nhs-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("NHS molar excess reaction, dual-wavelength DOL & hydrolysis half-life", () => {
  const rx = computeMolarExcessRxn({ proteinMg: 1.5, proteinMwKda: 150, rxnVolMl: 1, molarExcess: 10, reagentStockMm: 10 });
  assert.ok(rx.ok && Math.abs(rx.proteinNmol - 10) < 1e-12 && Math.abs(rx.reagentUl - 10) < 1e-12 && rx.dmsoSafe === true);
  const dol = computeDolSpectro({ a280: 1.0, aDye: 0.5, epsProtein: 210000, epsDye: 70000, correctionFactor280: 0.1 });
  assert.ok(dol.ok && dol.dol > 1.5 && dol.dol < 1.6);
  const h7 = computeHydrolysisHalfLife({ ph: 7.0 });
  const h8 = computeHydrolysisHalfLife({ ph: 8.5 });
  assert.ok(h7.ok && h8.ok && h8.tHalfMin < h7.tHalfMin);
});

console.log(`\n${passed}/${passed} checks passed.`);
