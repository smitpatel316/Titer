// Sweep 188 lane C pins: new stats Batches 108-111 (PET-PEESE, MR,
// Rubin, Cliff, Breusch-Pagan/White, Jarque-Bera, GSEA, DESeq).
// UNRUN (code-reading sweep; gate runs these).
import assert from "node:assert/strict";
import { parseEffectSeText, computePetPeese } from "../../src/stats/column/pet-peese-meta";
import { parseMrVariantText } from "../../src/stats/column/mendelian-randomization-ivw";
import { parseImputationText } from "../../src/stats/column/rubin-mi-pooling";
import { parseXyPairText, computeBreuschPaganWhite } from "../../src/stats/xy/breusch-pagan-white";
import { parseValueListText } from "../../src/stats/column/jarque-bera-normality";
import { parseRankedSetText, computeGseaEnrichment } from "../../src/stats/column/gsea-enrichment-score";
import { computeDeseqSizeFactors } from "../../src/stats/column/deseq-median-ratio";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

// C1: a corrupt first data row (NaN/Inf tokens start with a letter)
// must not be swallowed as a header; real headers still parse.
// (DESeq's sibling was fixed in PR #889 b9b9fed8; Cliff's single-
// letter group label cannot swallow a numeric row.)
check("header-swallow: NaN/Inf first row rejected in 6 parsers", () => {
  assert.ok(!parseEffectSeText("NaN,NaN\n0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2").ok);
  assert.ok(!parseEffectSeText("effect,inf\n0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2").ok);
  assert.ok(parseEffectSeText("effect,se\n0.5,0.05\n0.45,0.1\n0.4,0.15\n0.35,0.2").ok);
  assert.ok(!parseMrVariantText("NaN,NaN,NaN\n0.1,0.05,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04").ok);
  assert.ok(parseMrVariantText("bx,by,sy\n0.1,0.05,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04").ok);
  assert.ok(!parseImputationText("inf,inf\n1.0,0.2\n1.2,0.2\n0.8,0.2").ok);
  assert.ok(parseImputationText("estimate,se\n1.0,0.2\n1.2,0.2\n0.8,0.2").ok);
  assert.ok(!parseXyPairText("NaN,NaN\n1,1.1\n2,1.8\n3,3.3\n4,3.6\n5,5.5\n6,5.4").ok);
  assert.ok(parseXyPairText("x,y\n1,1.1\n2,1.8\n3,3.3\n4,3.6\n5,5.5\n6,5.4").ok);
  assert.ok(!parseValueListText("NaN,1,2,3,4,5,6,7,8").ok);
  assert.ok(!parseValueListText("Infinity,1,2,3,4,5,6,7,8").ok);
  assert.ok(parseValueListText("value,1,2,3,4,5,6,7,8").ok);
  const gseaRows = "5,1\n4,1\n3,1\n2,0\n1,0\n0,0\n-1,0\n-2,0\n-3,0\n-4,0";
  assert.ok(!parseRankedSetText(`NaN,1\n${gseaRows}`).ok);
  assert.ok(parseRankedSetText(`score,inset\n${gseaRows}`).ok);
});

// C2: BP/White LM is invariant under affine x transforms and y
// scaling; uncentered normal equations on raw x/x^2 broke this for
// large-offset / tiny-scale x, and squared huge residuals overflowed.
check("breusch-pagan-white: affine/scale invariance", () => {
  const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const y = [1.1, 1.8, 3.3, 3.6, 5.5, 5.4, 7.7, 7.2, 9.9, 9];
  const base = computeBreuschPaganWhite({ x, y });
  assert.ok(base.ok);
  for (const variant of [
    { x: x.map((v) => v + 1e9), y },
    { x: x.map((v) => v * 1e-9), y },
    { x, y: y.map((v) => v * 1e200) },
  ]) {
    const r = computeBreuschPaganWhite(variant);
    assert.ok(r.ok, "variant computes");
    assert.ok(Math.abs(r.bpLm - base.bpLm) < 1e-4, `bpLm ${r.bpLm} vs ${base.bpLm}`);
    assert.ok(Math.abs(r.whiteLm - base.whiteLm) < 1e-4, `whiteLm ${r.whiteLm} vs ${base.whiteLm}`);
  }
});

// C3: GSEA hit-weight sum must not overflow to Infinity (which
// zeroed hit steps and returned a wrong finite ES).
check("gsea: huge hit scores still give ES=1 when hits rank top", () => {
  const genes = [9e307, 8.5e307, 8e307].map((score) => ({ score, inSet: true }))
    .concat([1, 0, -1, -2, -3, -4, -5].map((score) => ({ score, inSet: false })));
  const r = computeGseaEnrichment({ genes });
  assert.ok(r.ok && r.enrichmentScore > 0.99 && r.peakPosition === 3 && r.leadingEdge === 3);
});

// C4: DESeq normalized totals must not return Infinity with ok:true.
check("deseq: non-finite normalized totals refused", () => {
  const r = computeDeseqSizeFactors({
    counts: [[1e308, 1e308], [1e308, 1e308], [1e308, 1e308]],
  });
  assert.ok(!r.ok);
});

// C5: PET-PEESE interceptSe must not return Infinity with ok:true
// (squared residuals overflow); ordinary input still computes.
check("pet-peese: non-finite intercept SE refused", () => {
  const studies = Array.from({ length: 40 }, (_, i) => ({
    effect: i % 2 ? -1e200 : 1e200,
    se: 0.1 + 0.01 * (i % 5),
  }));
  assert.ok(!computePetPeese({ studies }).ok);
  const ok = computePetPeese({ studies: [
    { effect: 0.5, se: 0.05 }, { effect: 0.45, se: 0.1 },
    { effect: 0.4, se: 0.15 }, { effect: 0.35, se: 0.2 },
    { effect: 0.3, se: 0.25 }] });
  assert.ok(ok.ok && Number.isFinite(ok.pet.interceptSe));
});

console.log(`${passed}/5 sweep188 stats108-111 pins passed.`);
