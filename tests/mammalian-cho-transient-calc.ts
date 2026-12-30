import assert from "node:assert/strict";
import { computeChoFeedEnhancer, computePeiDnaComplexMix, computeTiterSpecificQp } from "../src/lib/mammalian-cho-transient-calc";

const p = computePeiDnaComplexMix({ cultureVolL: 1 });
assert.ok(p.ok && p.dnaMg === 1 && p.peiMg === 3);
const f = computeChoFeedEnhancer({ cultureVolMl: 500 });
assert.ok(f.ok && Math.abs(f.feedVolMl - 25) < 1e-6 && Math.abs(f.enhancerVolUl - (500 * 3 * 1000) / 497) < 1e-6); // exact dilution (sweep194)
const q = computeTiterSpecificQp({ titerMgL: 300, ivcdMillionCellsDayMl: 20 });
assert.ok(q.ok && Math.abs(q.qpPgCellDay - 15) < 1e-6);
assert.ok(!computePeiDnaComplexMix({ cultureVolL: 0 }).ok);
console.log("1/1 mammalian-cho-transient-calc tests passed.");
