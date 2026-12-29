import assert from "node:assert/strict";
import { computePetPeese, parseEffectSeText } from "../src/stats/column/pet-peese-meta";
const r = computePetPeese({ studies: [
  { effect: 0.5, se: 0.05 }, { effect: 0.45, se: 0.1 }, { effect: 0.4, se: 0.15 },
  { effect: 0.35, se: 0.2 }, { effect: 0.3, se: 0.25 }] });
assert.ok(r.ok && r.pet.intercept > 0.5 && r.pet.intercept < 0.65);
assert.ok(r.ok && (r.chosen === "PET" || r.chosen === "PEESE") && Number.isFinite(r.corrected));
const flat = computePetPeese({ studies: [
  { effect: 0.4, se: 0.05 }, { effect: 0.41, se: 0.1 }, { effect: 0.39, se: 0.15 },
  { effect: 0.4, se: 0.2 }, { effect: 0.41, se: 0.25 }] });
assert.ok(flat.ok && Math.abs(flat.pet.intercept - 0.4) < 0.05);
const p = parseEffectSeText("effect,se\n0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2");
assert.ok(p.ok && p.studies.length === 4);
assert.ok(!parseEffectSeText("0.5,NaN\n0.4,0.1\n0.3,0.2\n0.2,0.3").ok);
assert.ok(!computePetPeese({ studies: [{ effect: 1, se: 0 }, { effect: 1, se: 1 }, { effect: 1, se: 2 }, { effect: 1, se: 3 }] }).ok);
console.log("1/1 pet-peese-meta tests passed.");
