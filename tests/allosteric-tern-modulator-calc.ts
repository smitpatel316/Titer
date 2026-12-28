import assert from "node:assert/strict";
import { computeAllostericEfficacyAb, computeAtcmAffinityShift, computeSchildCeilingAlpha } from "../src/lib/allosteric-tern-modulator-calc";

const a = computeAtcmAffinityShift({ kdANm: 50, kbNm: 100, modulatorConcNm: 500, alpha: 10 });
assert.ok(a.ok && a.appKdNm < 50);
const s = computeSchildCeilingAlpha({ kbNm: 100, alpha: 0.2 });
assert.ok(s.ok && Math.abs(s.maxDoseRatio - 5) < 0.01);
const e = computeAllostericEfficacyAb({ alpha: 5, beta: 2, modulatorConcNm: 200, kbNm: 100 });
assert.ok(e.ok && e.alphaBeta === 10 && e.relativeEmMax > 1);
assert.ok(!computeSchildCeilingAlpha({ kbNm: 100, alpha: 2 }).ok);
console.log("1/1 allosteric-tern-modulator-calc tests passed.");