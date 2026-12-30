import assert from "node:assert/strict";
import { computeInhC2hrCheck, computeRifC2hrCheck, computeTbWeightBand } from "../src/lib/isoniazid-rifampin-tdm-calc";

const inh = computeInhC2hrCheck({ c2hrMgL: 4.5 });
assert.equal(inh.ok && inh.status, "Therapeutic (3-6 mg/L)");

const rif = computeRifC2hrCheck({ c2hrMgL: 6, c6hrMgL: 12 });
assert.equal(rif.ok && rif.delayedAbsorption, true);

const tb = computeTbWeightBand({ weightKg: 65 });
assert.equal(tb.ok && tb.rifMg, 600);

assert.equal(computeTbWeightBand({ weightKg: 10 }).ok, false);
console.log("ok   isoniazid-rifampin-tdm-calc tests passed");
