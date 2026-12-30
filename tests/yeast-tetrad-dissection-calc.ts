import assert from "node:assert/strict";
import {
  computeTetradChi2Segregation,
  computeTetradMapDistance,
  computeTetradSporeViability,
  parseStrictFinite,
} from "../src/lib/yeast-tetrad-dissection-calc";

assert.equal(parseStrictFinite("60"), 60);
assert.equal(parseStrictFinite(""), null);
const mp = computeTetradMapDistance({ pd: 60, npd: 4, t: 36 });
assert.ok(mp.ok && Math.abs(mp.mapDistanceCm - 30) < 1e-9 && mp.linkageNote.startsWith("Linked"));
const vb = computeTetradSporeViability({ viableSpores: 180, dissectedTetrads: 50 });
assert.ok(vb.ok && Math.abs(vb.viabilityPct - 90) < 1e-9);
const ch = computeTetradChi2Segregation({ pd: 60, npd: 4, t: 36 });
assert.ok(ch.ok && ch.chi2 > 100);
assert.ok(!computeTetradSporeViability({ viableSpores: 210, dissectedTetrads: 50 }).ok);
assert.ok(!computeTetradMapDistance({ pd: 0, npd: 0, t: 0 }).ok);
console.log("1/1 yeast-tetrad-dissection-calc tests passed.");
