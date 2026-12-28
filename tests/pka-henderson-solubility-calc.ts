import assert from "node:assert/strict";
import { computeHhPhSolubility, computePkaBcsDoseNumber, computeSaltScreenPhmax } from "../src/lib/pka-henderson-solubility-calc";

const h = computeHhPhSolubility({ s0MgMl: 0.05, pKa: 8, pH: 6, ionType: "base" });
assert.ok(h.ok && Math.abs(h.foldOverIntrinsic - 101) < 1e-6);
const b = computePkaBcsDoseNumber({ maxDoseMg: 100, minSolubilityMgMl: 0.5 });
assert.ok(b.ok && b.highSolubility && Math.abs(b.doseNumber - 0.8) < 1e-6);
const s = computeSaltScreenPhmax({ pKa: 8, s0MgMl: 0.05, kspSaltMgMl: 5 });
assert.ok(s.ok && Math.abs(s.pHMax - 6) < 1e-6);
assert.ok(!computeHhPhSolubility({ s0MgMl: -1, pKa: 8, pH: 6 }).ok);
console.log("1/1 pka-henderson-solubility-calc tests passed.");