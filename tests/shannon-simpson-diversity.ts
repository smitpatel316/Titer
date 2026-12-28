import assert from "node:assert/strict";
import { computeShannonSimpsonDiversity, parseTaxonCountsText } from "../src/stats/contingency/shannon-simpson-diversity";

const p = parseTaxonCountsText("taxon,count\nA,45\nB,32\nC,18\nD,1\nE,1\nF,2");
assert.ok(p.ok);
const r = computeShannonSimpsonDiversity({ counts: p.counts });
assert.ok(r.ok && r.richnessS === 6 && r.shannonH > 1 && r.simpsonOneMinusD > 0.5 && r.chao1 > 6);
assert.ok(!parseTaxonCountsText("NaN,5\nB,10").ok);
assert.ok(!parseTaxonCountsText("A,-1\nB,10").ok);
console.log("1/1 shannon-simpson-diversity tests passed.");