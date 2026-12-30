import assert from "node:assert/strict";
import { computeTeicoLoadingDose, computeTeicoRenalInterval, computeTeicoTroughTarget } from "../src/lib/teicoplanin-trough-pk-calc";
assert.equal(computeTeicoLoadingDose({ weightKg: 70 }).ok, true);
assert.equal(computeTeicoTroughTarget({ cminMgL: 22 }).ok, true);
assert.equal(computeTeicoRenalInterval({ crclMlMin: 50 }).ok, true);
assert.equal(computeTeicoTroughTarget({ cminMgL: -1 }).ok, false);
console.log("ok   teicoplanin-trough-pk-calc tests passed");
