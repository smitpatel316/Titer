import assert from "node:assert/strict";
import { computeGseaEnrichment, parseRankedSetText } from "../src/stats/column/gsea-enrichment-score";
const genes = [5,4,3].map((score) => ({ score, inSet: true }))
  .concat([2,1,0.5,0,-1,-2,-3].map((score) => ({ score, inSet: false })));
const r = computeGseaEnrichment({ genes });
assert.ok(r.ok && Math.abs(r.enrichmentScore - 1) < 1e-12 && r.peakPosition === 3 && r.leadingEdge === 3);
const bottom = computeGseaEnrichment({ genes: genes.map((g) => ({ score: g.score, inSet: !g.inSet })) });
assert.ok(bottom.ok && bottom.enrichmentScore < 0);
const p = parseRankedSetText("score,inset\n5,1\n4,1\n3,1\n2,0\n1,0\n0,0\n-1,0\n-2,0\n-3,0\n-4,0");
assert.ok(p.ok && p.genes.length === 10);
assert.ok(!parseRankedSetText("5,2\n4,1\n3,1\n2,0\n1,0\n0,0\n-1,0\n-2,0\n-3,0\n-4,0").ok);
console.log("1/1 gsea-enrichment-score tests passed.");
