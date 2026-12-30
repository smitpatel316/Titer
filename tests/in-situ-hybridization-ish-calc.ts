import assert from "node:assert/strict";
import {
  computeIshFormamideTm,
  computeIshProbeDilution,
  computeIshSnr,
  parseStrictFinite,
} from "../src/lib/in-situ-hybridization-ish-calc";

assert.equal(parseStrictFinite("1000"), 1000);
assert.equal(parseStrictFinite(" "), null);
const dil = computeIshProbeDilution({ stockNm: 1000, targetNm: 50, finalVolUl: 200 });
assert.ok(dil.ok && Math.abs(dil.probeVolUl - 10) < 1e-9 && Math.abs(dil.bufferVolUl - 190) < 1e-9);
const tm = computeIshFormamideTm({ baseTmC: 82, formamidePct: 50 });
assert.ok(tm.ok && Math.abs(tm.effectiveTmC - 49.5) < 1e-9 && Math.abs(tm.washTmC - 51.5) < 1e-9);
const snr = computeIshSnr({ signalIntensity: 850, backgroundMean: 50, backgroundSd: 20 });
assert.ok(snr.ok && Math.abs(snr.sbr - 17) < 1e-9 && Math.abs(snr.snr - 40) < 1e-9);
assert.ok(!computeIshProbeDilution({ stockNm: 100, targetNm: 200, finalVolUl: 200 }).ok);
assert.ok(!computeIshFormamideTm({ baseTmC: 82, formamidePct: 120 }).ok);
assert.ok(!computeIshSnr({ signalIntensity: 850, backgroundMean: 0, backgroundSd: 20 }).ok);
console.log("1/1 in-situ-hybridization-ish-calc tests passed.");
