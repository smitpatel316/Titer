import assert from "node:assert/strict";
import { computeVariantAlleleFrequency, parseVariantCountsText } from "../src/stats/column/variant-allele-frequency";
const r = computeVariantAlleleFrequency({ variants: [{ alt: 25, ref: 75 }, { alt: 48, ref: 52 }, { alt: 5, ref: 95 }] });
assert.ok(r.ok && Math.abs(r.firstVaf - 0.25) < 1e-12 && r.firstCiLo < 0.25 && r.firstCiHi > 0.25);
assert.ok(r.ok && r.depthForDetection > 100 && r.depthForDetection < 200);
const p = parseVariantCountsText("alt,ref\n25,75\n48,52");
assert.ok(p.ok && p.variants.length === 2);
assert.ok(!computeVariantAlleleFrequency({ variants: [{ alt: 0, ref: 0 }] }).ok);
console.log("1/1 variant-allele-frequency tests passed.");
