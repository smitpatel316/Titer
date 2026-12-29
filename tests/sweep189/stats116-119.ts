// Sweep 189 lane C pins: new stats Batches 116-119 (Theil-Sen,
// ChIP-qPCR, Jonckheere-Terpstra, fragment profile, D'Agostino-
// Pearson, supercoil, meta heterogeneity, stain index).
// UNRUN (code-reading sweep; gate runs these).
import assert from "node:assert/strict";
import { computeTheilSen, parseXyText } from "../../src/stats/column/theil-sen-slope";
import { computeChipQpcrPercentInput, parseChipText } from "../../src/stats/column/chip-qpcr-percent-input";
import { computeJonckheereTerpstraTrend, parseGroupsText } from "../../src/stats/column/jonckheere-terpstra-trend";
import { computeFragmentProfile, parseFragmentText } from "../../src/stats/column/dna-fragment-size-profile";
import { computeDagostinoPearson, parseValuesText } from "../../src/stats/column/dagostino-pearson-omnibus";
import { computeSupercoilFraction, parseTopologyText } from "../../src/stats/column/plasmid-supercoil-fraction";
import { computeMetaHeterogeneity, parseEffectsText } from "../../src/stats/column/meta-heterogeneity-i2";
import { computeTitrationStainIndex, parseTitrationText } from "../../src/stats/column/antibody-titration-stain-index";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("parsers: NaN/Inf first row rejected, real headers parse (all 8)", () => {
  assert.ok(!parseXyText("NaN,1\n1,3\n2,5").ok && parseXyText("x,y\n0,1\n1,3\n2,5").ok);
  assert.ok(!parseChipText("Inf,30,34").ok && parseChipText("ctIp,ctInput,ctIgg\n28,30,34").ok);
  assert.ok(!parseGroupsText("NaN,2\n3,4").ok);
  assert.ok(!parseFragmentText("NaN,10\n1500,60").ok && parseFragmentText("size,mass\n200,10\n1500,60").ok);
  assert.ok(!parseValuesText("NaN " + "1 ".repeat(25)).ok);
  assert.ok(!parseTopologyText("NaN,15,5").ok && parseTopologyText("supercoiled,nicked,linear\n80,15,5").ok);
  assert.ok(!parseEffectsText("NaN,0.1\n0.5,0.15").ok && parseEffectsText("effect,se\n0.2,0.1\n0.5,0.15").ok);
  assert.ok(!parseTitrationText("NaN,1000,100,50\n0.5,600,90,30").ok
    && parseTitrationText("concentration,mfi+,mfi-,sd-\n1,1000,100,50\n0.5,600,90,30").ok);
});

check("theil-sen: even-count median and dx overflow do not spuriously reject/misread", () => {
  const big = computeTheilSen({ points: [
    { x: 0, y: 0 }, { x: 0.5, y: 5e307 }, { x: 1, y: 1e308 }, { x: 1.5, y: 1.5e308 }] });
  assert.ok(big.ok && big.slope === 1e308 && big.intercept === 0, JSON.stringify(big));
  const wide = computeTheilSen({ points: [
    { x: -1e308, y: 0 }, { x: 1e308, y: 1e308 }, { x: 0, y: 0 }] });
  assert.ok(wide.ok && wide.slope === 0.5 && wide.intercept === 5e307, JSON.stringify(wide));
});

check("theil-sen: tau is tie-adjusted tau-b, not gamma over untied pairs", () => {
  const r = computeTheilSen({ points: [
    { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }, { x: 3, y: 1 }] });
  assert.ok(r.ok && Math.abs(r.tau - 3 / Math.sqrt(18)) < 1e-12, JSON.stringify(r));
});

check("chip-qpcr: fold-over-IgG denominator is disclosed", () => {
  const r = computeChipQpcrPercentInput({ sites: [
    { ctIp: 28, ctInput: 30, ctIgg: 34 }, { ctIp: 29, ctInput: 30 }] });
  assert.ok(r.ok && r.foldSites === 1 && r.meanFoldOverIgg === 64);
  assert.ok(r.ok && String(r.tableData.rows[2][0]).includes("n=1"));
});

check("jonckheere-terpstra: continuity correction + tie variance", () => {
  const tiny = computeJonckheereTerpstraTrend({ groups: [[1], [2]] });
  assert.ok(tiny.ok && tiny.z === 0 && tiny.pIncreasing === 0.5, JSON.stringify(tiny));
  const sep = computeJonckheereTerpstraTrend({ groups: [[1, 2], [3, 4], [5, 6]] });
  // Exact one-sided p = 1/90 = 0.0111; uncorrected normal read 0.0086.
  assert.ok(sep.ok && sep.pIncreasing > 0.01 && sep.pIncreasing < 0.02, JSON.stringify(sep));
  const tied = computeJonckheereTerpstraTrend({ groups: [[1, 1], [2, 2]] });
  assert.ok(tied.ok && tied.pIncreasing < 0.11, JSON.stringify(tied));
  const allTied = computeJonckheereTerpstraTrend({ groups: [[1, 1], [1, 1]] });
  assert.ok(allTied.ok && allTied.z === 0 && allTied.pIncreasing === 0.5);
});

check("fragment profile: huge masses normalize instead of NaN-rejecting", () => {
  const r = computeFragmentProfile({ bins: [
    { sizeBp: 200, mass: 1e308 }, { sizeBp: 1500, mass: 1e308 }] });
  assert.ok(r.ok && r.weightedMeanBp === 850 && r.pctAtOrAbove === 50, JSON.stringify(r));
});

check("dagostino-pearson: scale-invariant at 1e100/1e200, b2 labelled", () => {
  const base = [-2, -1.5, -1, -0.5, -0.25, 0, 0.25, 0.5, 1, 1.5, 2,
    -1.8, -0.8, 0.8, 1.8, -0.3, 0.3, -1.2, 1.2, 0.1];
  const r0 = computeDagostinoPearson({ values: base });
  for (const s of [1e100, 1e200]) {
    const r = computeDagostinoPearson({ values: base.map((x) => x * s) });
    assert.ok(r.ok && r0.ok && Math.abs(r.k2 - r0.k2) < 1e-6, JSON.stringify(r));
  }
  assert.ok(r0.ok && String(r0.tableData.rows[1][0]).includes("b2"));
});

check("supercoil: huge intensities scale; single replicate SD is n/a", () => {
  const r = computeSupercoilFraction({ rows: [{ supercoiled: 1e308, nicked: 1e308, linear: 0 }] });
  assert.ok(r.ok && r.meanSupercoiledPct === 50, JSON.stringify(r));
  assert.ok(r.ok && String(r.tableData.rows[1][1]).includes("n/a"));
});

check("meta heterogeneity: SE/effect scale extremes with representable results", () => {
  const hugeSe = computeMetaHeterogeneity({ studies: [{ effect: 0, se: 1e200 }, { effect: 1, se: 1e200 }] });
  assert.ok(hugeSe.ok && hugeSe.fixedEffect === 0.5 && hugeSe.randomEffect === 0.5
    && hugeSe.i2Pct === 0 && hugeSe.tau2 === 0, JSON.stringify(hugeSe));
  const tinySe = computeMetaHeterogeneity({ studies: [{ effect: 0, se: 1e-160 }, { effect: 1e-159, se: 1e-160 }] });
  assert.ok(tinySe.ok && Math.abs(tinySe.q - 50) < 1e-9 && Math.abs(tinySe.i2Pct - 98) < 1e-9,
    JSON.stringify(tinySe));
  const hugeFx = computeMetaHeterogeneity({ studies: [{ effect: 1e308, se: 1 }, { effect: 1e308, se: 1 }] });
  assert.ok(hugeFx.ok && hugeFx.fixedEffect === 1e308 && hugeFx.q === 0, JSON.stringify(hugeFx));
});

check("stain index: scaled SI, lowest-concentration tie-break, no-separation warning", () => {
  const huge = computeTitrationStainIndex({ points: [
    { concentration: 1, mfiPositive: 1e308, mfiNegative: -1e308, sdNegative: 1e308 },
    { concentration: 0.5, mfiPositive: 100, mfiNegative: 90, sdNegative: 30 }] });
  assert.ok(huge.ok && huge.optimalConcentration === 1 && huge.maxStainIndex === 1, JSON.stringify(huge));
  const tie = computeTitrationStainIndex({ points: [
    { concentration: 2, mfiPositive: 1000, mfiNegative: 100, sdNegative: 50 },
    { concentration: 1, mfiPositive: 1000, mfiNegative: 100, sdNegative: 50 }] });
  assert.ok(tie.ok && tie.optimalConcentration === 1);
  const none = computeTitrationStainIndex({ points: [
    { concentration: 1, mfiPositive: 50, mfiNegative: 100, sdNegative: 50 },
    { concentration: 0.5, mfiPositive: 60, mfiNegative: 100, sdNegative: 50 }] });
  assert.ok(none.ok && String(none.tableData.rows[2][1]).includes("Warning"));
});

console.log(`${passed}/${passed} sweep189 stats116-119 pins passed.`);
