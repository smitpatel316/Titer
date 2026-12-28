/// <reference types="node" />
import assert from "node:assert/strict";
import { computeDbcLoadSizing, computeIexResinPh, computeSaltGradientCv } from "../src/lib/chromatography-ion-exchange-calc";

let passed = 0;
function check(name: string, fn: () => void) { fn(); console.log(`ok   ${name}`); passed++; }

check("IEX resin selection, linear salt gradient CV & DBC load sizing", () => {
  const aex = computeIexResinPh({ proteinPi: 6.0, bufferPh: 8.0 });
  const cex = computeIexResinPh({ proteinPi: 9.0, bufferPh: 6.5 });
  assert.ok(aex.ok && aex.netChargeSign === "negative" && aex.recommendedResin.includes("Anion"));
  assert.ok(cex.ok && cex.netChargeSign === "positive" && cex.recommendedResin.includes("Cation"));
  const sg = computeSaltGradientCv({ columnVolMl: 5, gradientCv: 20, flowRateMlMin: 5, startSaltMm: 0, endSaltMm: 500 });
  assert.ok(sg.ok && sg.gradientVolMl === 100 && sg.durationMin === 20 && sg.slopeMmPerCv === 25);
  const dbc = computeDbcLoadSizing({ proteinMassMg: 200, dbcMgMl: 40, safetyFactor: 0.8, columnVolMl: 5 });
  assert.ok(dbc.ok && dbc.maxLoadMg === 160 && dbc.cyclesNeeded === 2);
});

console.log(`\n${passed}/${passed} checks passed.`);
