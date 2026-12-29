import assert from "node:assert/strict";
import { computeHartungKnapp, parseStudyEffectText } from "../src/stats/column/hartung-knapp-meta";
const same = computeHartungKnapp({ studies: [
  { effect: 0.5, se: 0.1 }, { effect: 0.5, se: 0.1 }, { effect: 0.5, se: 0.1 }, { effect: 0.5, se: 0.1 }] });
assert.ok(same.ok && Math.abs(same.pooled - 0.5) < 1e-12 && same.tau2 === 0);
const r = computeHartungKnapp({ studies: [
  { effect: 0.5, se: 0.1 }, { effect: 0.3, se: 0.15 }, { effect: 0.7, se: 0.2 },
  { effect: 0.45, se: 0.12 }, { effect: 0.6, se: 0.18 }] });
assert.ok(r.ok && r.ciLo < r.pooled && r.pooled < r.ciHi && r.piLo <= r.ciLo && r.piHi >= r.ciHi);
const p = parseStudyEffectText("effect,se\n0.5,0.1\n0.3,0.15\n0.7,0.2");
assert.ok(p.ok && p.studies.length === 3);
assert.ok(!computeHartungKnapp({ studies: [{ effect: 0.5, se: 0 }, { effect: 0.3, se: 0.1 }, { effect: 0.4, se: 0.1 }] }).ok);
console.log("1/1 hartung-knapp-meta tests passed.");
