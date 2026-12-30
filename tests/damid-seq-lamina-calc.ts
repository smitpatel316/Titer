import assert from "node:assert/strict";
import { computeDamidDpniDigest, computeDamidEnrichment, computeDamidGatcDensity } from "../src/lib/damid-seq-lamina-calc";
assert.equal(computeDamidEnrichment({ damPoi: 40, damOnly: 10 }).ok, true);
assert.equal(computeDamidGatcDensity({ gatcSites: 12000000, genomeMb: 3000 }).ok, true);
assert.equal(computeDamidDpniDigest({ nReactions: 4 }).ok, true);
assert.equal(computeDamidEnrichment({ damPoi: 10, damOnly: 0 }).ok, false);
console.log("ok   damid-seq-lamina-calc tests passed");
