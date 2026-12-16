/// <reference types="node" />
// Lane B (stats/tables/store) CodeRabbit pins, Round 15.
// Run: node --import tsx tests/plane15/b.ts
// FIX pins fail on origin/main (63e5e290) and pass on this head; CONTROL
// pins (Low#123/#189/#179/#180 landed earlier, Low#249 runner resolution
// via #235 Low#256) pass on both. The stats FIX sections transplant the
// unlanded second commit of closed PR #225 (dbc070f0, never merged — only
// its first commit d2d7491a landed via staging/2.6.1), re-verified against
// current main; Low#105-109/#112/#113 hunks of that commit are excluded
// here because open PR #243 already owns them.
import { readFileSync } from "node:fs";
import { ok } from "node:assert/strict";
import { fileURLToPath } from "node:url";
const { startR } = await import("../../src/stats/webr");
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
const { runAnalysis } = await import("../../src/stats/index");
const { quantileType6Of: quantileType6OfImpl } = await import("../../src/stats/column/base");
const quantileType6Of = quantileType6OfImpl ?? ((v: readonly number[], p: number) => { void v; void p; return null; });
const { isCancellationError: isCancellationErrorImpl } = await import("../../src/stats/mixed/mixed-effects");
const isCancellationError = isCancellationErrorImpl ?? ((e: unknown) => { void e; return false; });
import { compareManyModelsRCode } from "../../src/stats/xy/nonlinear-global";
import { modelSpec } from "../../src/stats/xy/nonlinear-models";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { adjustPValues } from "../../src/stats/column/base";
import { runNormalize } from "../../src/stats/xy/normalize";
import { readTable } from "../../src/lib/dataset";
import { evalNamedVector, EvalCancelledError } from "../../src/stats/webr";
import { runDescriptiveStatistics } from "../../src/stats/column/descriptive-statistics";
import { zscoreValues } from "../../src/stats/column/transform-data";
import { linearRegressionSpec } from "../../src/stats/xy/linear-regression";
import { oneSampleTSpec } from "../../src/stats/column/one-sample-t";
import { runMixedModel } from "../../src/stats/column/mixed-model";
import { computeBlandAltmanProportionalBias, computeBlandAltmanRatio } from "../../src/stats/column/bland-altman";
import { runMultifactorAnova } from "../../src/stats/multiple/multifactor-anova";
import { expandDesign, levelsOnRows } from "../../src/stats/multiple/predictors";
import { runNestedAnova } from "../../src/stats/nested/nested-anova";
import { checksOf } from "../../src/stats/report/checks";
import { conclusionOf } from "../../src/stats/report/conclusion";

let passed = 0;
let failed = 0;
const check = (cond: boolean, label: string) => {
  try {
    ok(cond, label);
    passed++;
    console.log(`ok - ${label}`);
  } catch (e) {
    failed++;
    console.log(`FAIL - ${label}: ${e instanceof Error ? e.message : String(e)}`);
  }
};
const run = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
  } catch (e) {
    failed++;
    console.log(`FAIL - ${name} threw: ${e instanceof Error ? e.message : String(e)}`);
  }
};

// Low#189: 1-(1-p)^m must not round tiny p to 0.
{
  const p = 1e-17;
  const adj = adjustPValues([p, 0.5], "sidak");
  check(adj[0] != null && adj[0] > 0 && Math.abs(adj[0]! - 2e-17) / 2e-17 < 0.01, `Low189 sidak preserves tiny p (${adj[0]})`);
  const holm = adjustPValues([p, 0.5], "holm-sidak");
  check(holm[0] != null && holm[0] > 0, `Low189 holm-sidak preserves tiny p (${holm[0]})`);
  const ordinary = adjustPValues([0.05, 0.5], "sidak");
  check(Math.abs(ordinary[0]! - (1 - 0.95 ** 2)) < 1e-12, "Low189 ordinary sidak unchanged");
}

// Low#123: mean of controls at MAX_VALUE scale stays finite through normalize.
{
  const ds = readTable({
    columns: ["", "Y", "C"],
    rows: [
      ["a", "1.7e308", "1.7e308"],
      ["b", "1.7e308", "1.7e308"],
      ["c", "1.7e308", "1.7e308"],
    ],
  });
  const out = await runNormalize(ds.columns, { normalizeMethod: "percent-of-mean-controls", ys: ["Y"], controls: ["C"] }, ds.titles);
  check(!("error" in out), "Low123 normalize runs");
  if (!("error" in out)) {
    const norm = (out as { normalized?: { reference: number; rows: { normalized: number | null }[] }[] }).normalized ?? [];
    const ref = norm[0]?.reference;
    const vals = norm.flatMap((c) => c.rows.map((r) => r.normalized));
    check(ref === 1.7e308 && Number.isFinite(ref), `Low123 control mean finite (ref=${ref})`);
    check(vals.length === 3 && vals.every((v) => v != null && Number.isFinite(v) && Math.abs(v - 100) < 1e-6), `Low123 percents finite ~100 (${vals})`);
  }
}

// Low#204: min/max/quartiles/geometric mean from original values at extreme scale.
{
  // Type-6 oracle: the TS helper matches R's quantile(type=6) on ordinary data.
  const ord = [3, 1, 4, 1, 5, 9, 2];
  const rq = await evalNamedVector(`c(a=quantile(c(${ord.join(",")}),0.25,type=6,names=FALSE),b=quantile(c(${ord.join(",")}),0.75,type=6,names=FALSE))`);
  check(Math.abs(quantileType6Of(ord, 0.25)! - rq.a!) < 1e-12, "Low204 type6 q1 matches R oracle");
  check(Math.abs(quantileType6Of(ord, 0.75)! - rq.b!) < 1e-12, "Low204 type6 q3 matches R oracle");
  const ds = readTable({ columns: ["", "Y"], rows: [["a", "1e-100"], ["b", "1e308"]] });
  const out = await runDescriptiveStatistics(ds.columns);
  check(!("error" in out), "Low204 descriptives run");
  if (!("error" in out)) {
    const g = (out as unknown as { groups: Record<string, number | null>[] }).groups[0];
    check(g.min === 1e-100, `Low204 min preserved (got ${g.min})`);
    check(g.q1 === 1e-100, `Low204 q1 preserved (got ${g.q1})`);
    check(g.geoMean != null && Math.abs(g.geoMean / 1e104 - 1) < 1e-9, `Low204 geoMean ~1e104 (got ${g.geoMean})`);
    check(g.median != null && Math.abs(g.median / 5e307 - 1) < 1e-9, `Low204 median ~5e307 (got ${g.median})`);
  }
  const dsN = readTable({ columns: ["", "Y"], rows: [["a", "-1e-100"], ["b", "-1e308"]] });
  const outN = await runDescriptiveStatistics(dsN.columns);
  check(!("error" in outN), "Low204 negative descriptives run");
  if (!("error" in outN)) {
    const g = (outN as unknown as { groups: Record<string, number | null>[] }).groups[0];
    check(g.max === -1e-100, `Low204 negative max preserved (got ${g.max})`);
  }
}

// Low#206: weighted fixed-point fit must not report a zero slope SE.
{
  const k = 1e150;
  const noise = [1, -1, 2, -2, 1, -1];
  const gx = [1, 2, 3, 4, 5, 6].map((v) => v * k);
  const gy = [1, 2, 3, 4, 5, 6].map((v, i) => (2 * v + 1e-13 * noise[i]) * k);
  const code = linearRegressionSpec.rCode!(
    [{ name: "X", values: gx }, { name: "Y", values: gy }],
    { fixedPoint: { x: k, y: 2 * k }, weights: "1/y2" } as never,
  );
  const v = await evalNamedVector(code);
  check(v.slopeSe != null && v.slopeSe > 0 && Number.isFinite(v.slopeSe), `Low206 weighted fp slope SE positive (got ${v.slopeSe})`);
  check(v.slope != null && Math.abs(v.slope - 2) < 1e-6, `Low206 slope ~2 (got ${v.slope})`);
}

// Low#114: one-sample md restores the estimate before subtracting the original mu.
{
  const code = oneSampleTSpec.rCode!(
    [{ name: "A", values: [-1e308, 1e308] }],
    { hypotheticalValue: 1e-100, gaussian: true, tails: "two-sided" } as never,
  );
  const v = await evalNamedVector(code);
  check(v.md0 === -1e-100, `Low114 md preserves tiny hypothetical (got ${v.md0})`);
  const codeO = oneSampleTSpec.rCode!(
    [{ name: "A", values: [1, 2, 3, 4] }],
    { hypotheticalValue: 1, gaussian: true, tails: "two-sided" } as never,
  );
  const vo = await evalNamedVector(codeO);
  check(vo.md0 != null && Math.abs(vo.md0 - 1.5) < 1e-12, `Low114 ordinary md unchanged (got ${vo.md0})`);
}

// Low#116: nonparametric two-way ranks from unscaled values (H = 1/3, not 0).
{
  const data = {
    columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
    rows: [
      ["Row 1", "-1e101", "1e101", "-2e-225", "-1e-225"],
      ["Row 2", "1e-225", "2e-225", "-4e-225", "4e-225"],
    ],
    groups: 2,
    replicates: 2,
  };
  const out = await runAnalysis("two-way-anova", data as never, {
    design: "nonparametric",
    posthoc: "none",
    posthocTarget: "groups",
  } as never);
  check(!("error" in out), `Low116 two-way nonparametric runs (${"error" in out ? out.error : ""})`);
  if (!("error" in out)) {
    const stat = (label: string) => (out as { stats: { label: string; value: number | null }[] }).stats.find((s) => s.label === label)?.value;
    const gh = stat("Group H");
    const rh = stat("Row H");
    check(gh != null && Math.abs(gh - 1 / 3) < 1e-9, `Low116 Group H = 1/3 (got ${gh})`);
    check(rh != null && Math.abs(rh - 1 / 3) < 1e-9, `Low116 Row H = 1/3 (got ${rh})`);
  }
}

// Low#117: nested SS restored sequentially (sc² overflows, SS does not).
{
  const ds = readTable({
    columns: ["", "A:S1:R1", "A:S2:R1", "B:S1:R1", "B:S2:R1", "C:S1:R1", "C:S2:R1"],
    rows: [["r1", "-1.4e154", "-1.3e154", "0", "1e153", "1.3e154", "1.4e154"]],
  });
  const out = await runNestedAnova(ds.columns, { posthoc: "none" } as never);
  check(!("error" in out), `Low117 nested runs (${"error" in out ? out.error : ""})`);
  if (!("error" in out)) {
    const ssw = (out as { stats: { label: string; value: number | null }[] }).stats.find((s) => s.label === "SS within groups")?.value;
    check(ssw != null && Number.isFinite(ssw) && ssw > 1e305 && ssw < 1e307, `Low117 SS within finite ~1.5e306 (got ${ssw})`);
  }
}

// Low#118: mixed-model comparisons at subnormal scale keep t/P/CI alive.
{
  const ds = readTable({
    columns: ["", "A", "B", "C"],
    rows: [
      ["s1", "5e-324", "1.5e-323", "2.5e-323"],
      ["s2", "1e-323", "2e-323", "3.5e-323"],
      ["s3", "2e-323", "3.5e-323", "4.5e-323"],
    ],
  });
  const out = await runMixedModel(ds.columns, { posthoc: "bonferroni", dfMethod: "legacy" } as never);
  check(!("error" in out), `Low118 mixed model runs (${"error" in out ? out.error : ""})`);
  if (!("error" in out)) {
    const comps = (out as { comparisons?: { p: number | null; low?: number | null; high?: number | null; diff: number | null }[] }).comparisons ?? [];
    check(comps.length > 0 && comps.every((c) => c.p != null && c.p > 0 && Number.isFinite(c.p)), `Low118 comparison P values positive (got ${comps.map((c) => c.p)})`);
    check(comps.every((c) => c.low != null && c.high != null && c.low < c.high), "Low118 CIs have nonzero width");
  }
}

// Low#122: z-score overflow fallback preserves near-constant deviations.
{
  const z = zscoreValues([1e308, 9.999999999999998e307, 9.999999999999998e307]);
  const want = [1.154701, -0.57735, -0.57735];
  check(z.every((v, i) => v != null && Math.abs(v - want[i]) < 1e-5), `Low122 near-constant z-scores (got ${z})`);
  const zc = zscoreValues([1e308, -1e308, 1e308, -1e308]);
  check(zc.every((v) => v != null && Number.isFinite(v) && Math.abs(Math.abs(v) - Math.sqrt(3) / 2) < 1e-9), `Low122 cross-sign control stays finite (got ${zc})`);
}

// Low#179/#180 (already fixed by sweep-128 — regression pins).
{
  const d = [4, 4, 0, 2, 0, 0];
  const at = (M: number) => d.map((v, i) => M + i + v / 2);
  const bt = (M: number) => d.map((v, i) => M + i - v / 2);
  const means0 = d.map((_, i) => i);
  const pb0 = computeBlandAltmanProportionalBias(means0, d);
  const pb15 = computeBlandAltmanProportionalBias(at(1e15).map((a, i) => (a + bt(1e15)[i]) / 2), d);
  check(pb0.slopeSe != null && pb15.slopeSe != null && Math.abs(pb15.slopeSe / pb0.slopeSe - 1) < 1e-9, `Low179 slope SE translation-invariant (0:${pb0.slopeSe} 1e15:${pb15.slopeSe})`);
  const ones = Array.from({ length: 9 }, () => 1);
  const ratio = computeBlandAltmanRatio([1e100, 1e-220, ...ones], [1e-220, 1e100, ...ones]);
  check(ratio != null && Math.abs(ratio.geometricMeanRatio - 1) < 1e-12 && Number.isFinite(ratio.lowerRatio) && Number.isFinite(ratio.upperRatio), `Low180 log-ratio finite at extremes (got ${ratio?.geometricMeanRatio})`);
}

// Low#188/#249: Dunnett controls — ambiguous labels rejected, saved spellings resolved.
{
  const ds249 = readTable({
    columns: ["Title", "Y", "F"],
    rows: [
      ["r1", "1", "A"], ["r2", "2", "A"], ["r3", "3", "A"],
      ["r4", "2", "a"], ["r5", "3", "a"], ["r6", "4", "a"],
      ["r7", "5", "B"], ["r8", "6", "B"], ["r9", "7", "B"],
    ],
  });
  const out249 = await runMultifactorAnova(ds249.columns, { response: "Y", factors: ["F"], posthoc: "dunnett", control: "a" } as never);
  check(!("error" in out249), `Low249 saved control "a" resolves to canonical A (${"error" in out249 ? out249.error : ""})`);
  if (!("error" in out249)) {
    const comps = (out249 as { comparisons?: { group1: string; group2: string }[] }).comparisons ?? [];
    check(comps.length === 1 && (comps[0].group1 === "A" || comps[0].group2 === "A"), `Low249 comparison is against A (got ${JSON.stringify(comps)})`);
  }
  const ds188 = readTable({
    columns: ["Title", "Y", "F1", "F2"],
    rows: [
      ["r1", "1", "A", "B) (C"], ["r2", "2", "A", "B) (C"],
      ["r3", "3", "A", "C"], ["r4", "4", "A", "C"],
      ["r5", "5", "A (B)", "B) (C"], ["r6", "6", "A (B)", "B) (C"],
      ["r7", "7", "A (B)", "C"], ["r8", "8", "A (B)", "C"],
    ],
  });
  const out188 = await runMultifactorAnova(ds188.columns, {
    response: "Y", factors: ["F1", "F2"], posthoc: "dunnett", posthocTerm: "F1:F2", control: "A (B) (C)",
  } as never);
  check("error" in out188 && /ambiguous/i.test(out188.error), `Low188 ambiguous Dunnett label rejected (got ${"error" in out188 ? out188.error : "no error"})`);
}

// Low#190 (regression): two-way RM sphericity check returned without an R evaluation.
{
  const checks190 = await checksOf(
    "two-way-anova",
    { design: "repeated-measures" } as never,
    [],
    { stats: [{ label: "Geisser-Greenhouse epsilon", value: 0.8 }], groups: [] } as never,
  );
  check(checks190.length === 1 && /Sphericity/.test(checks190[0].text), `Low190 sphericity check returned (got ${JSON.stringify(checks190)})`);
}

// Low#191 (regression): Brown-Forsythe verdict is shift-invariant.
{
  const mk = (offset: number) => {
    const cols = ["Title"];
    const rows: string[][] = [];
    const spreads = [1, 1, 3, 3, 1, 3, 1, 3];
    for (let g = 0; g < 8; g++) cols.push(`G${g}`);
    for (let r = 0; r < 4; r++) {
      const row = [`r${r}`];
      for (let g = 0; g < 8; g++) row.push(`${offset + r * spreads[g] + (r % 2) * 0.5 * spreads[g]}`);
      rows.push(row);
    }
    return readTable({ columns: cols, rows });
  };
  const verdict = async (offset: number) => {
    const ds = mk(offset);
    const result = { stats: [], groups: ds.columns.slice(1).map((c) => ({ name: c.name })) } as never;
    const cs = await checksOf("anova", {} as never, ds.columns, result);
    const t = cs.find((c) => c.text.startsWith("Equal SDs"))?.text ?? "";
    return { ok: cs.find((c) => c.text.startsWith("Equal SDs"))?.ok, text: t };
  };
  const v0 = await verdict(0);
  const v1 = await verdict(2 ** 43);
  check(v0.ok === v1.ok, `Low191 BF verdict shift-invariant (0:${v0.text} | 2^43:${v1.text})`);
}

// Low#192: nested diagnostics skipped on summary-format tables.
{
  const ds = readTable({
    columns: ["", "A:S1:R1", "A:S2:R1", "A:S3:R1", "A:S4:R1", "B:S1:R1", "B:S2:R1", "B:S3:R1", "B:S4:R1"],
    rows: [["r1", "1", "2", "3", "4", "2", "3", "4", "6"]],
  });
  const fake = { stats: [], groups: [{ name: "A" }, { name: "B" }] } as never;
  const skipped = await checksOf("nested-anova", undefined, ds.columns, fake, undefined, "mean-sd-n");
  check(skipped.length === 0, `Low192 nested checks skipped on summary format (got ${skipped.length})`);
  const kept = await checksOf("nested-anova", undefined, ds.columns, fake, undefined, "replicates");
  check(kept.length > 0, `Low192 nested checks run on replicates (got ${kept.length})`);
}

// Low#194: excluded (null-AICc) models reported separately from ranked ones.
{
  const text = conclusionOf(
    "nonlinear-regression",
    { compareModels: ["line", "quadratic"] } as never,
    {
      fit: { sets: ["Y"], rows: [] },
      groups: [],
      stats: [
        { label: "AICc (Line)", value: 12.3 },
        { label: "AICc (Quadratic)", value: null },
        { label: "Akaike weight (Line)", value: 0.9 },
      ],
    } as never,
    undefined,
    {} as never,
  );
  check(text != null && text.includes("2 models compared") && text.includes("1 has a valid AICc"), `Low194 excluded models counted separately (got ${text})`);
  check(text != null && text.includes("among the rankable models"), "Low194 winner qualified to rankable models");
}

// Low#195: many-model comparison applies the single-fit retry sequence.
{
  const line = modelSpec("line");
  const bad = {
    ...line,
    fit: "m<-lm(y~x+qqq)",
    retryFits: [{ fit: "m<-lm(y~x)", method: "lane-retry" }],
  };
  const v = await evalNamedVector(compareManyModelsRCode([1, 2, 3, 4], [2, 4, 6, 9], [bad, line], undefined)).catch(() => ({ ss0: null, ss1: null }));
  check(v.ss0 != null && Math.abs(v.ss0 - 0.3) < 1e-9, `Low195 retry rescues failing primary in many-model compare (ss0=${v.ss0})`);
  check(v.ss1 != null && Math.abs(v.ss1 - 0.3) < 1e-9, `Low195 ordinary model unchanged (ss1=${v.ss1})`);
  const allBad = { ...line, fit: "m<-lm(y~x+qqq)", retryFits: [{ fit: "m<-lm(y~x+qqq)", method: "lane-retry" }] };
  let threw = "";
  try {
    await evalNamedVector(compareManyModelsRCode([1, 2, 3, 4], [2, 4, 6, 9], [allBad], undefined));
  } catch (e) {
    threw = e instanceof Error ? e.message : String(e);
  }
  check(/qqq/.test(threw), `Low195 total failure still errors with the fit message (got ${threw})`);
}

// Low#196: unpaired MW note matches R's actual method (empirically verified below in-pin).
{
  // Empirical oracle: R's default wilcox.test on a small tied sample vs the
  // exact conditional enumeration and vs exact=FALSE (normal approximation).
  const x = [1, 2, 2, 4];
  const yv = [2, 3, 3, 5];
  const pooled = [...x, ...yv];
  const ranks = pooled.map((v) => {
    const lo = pooled.filter((u) => u < v).length;
    const hi = pooled.filter((u) => u <= v).length;
    return (lo + 1 + hi) / 2;
  });
  const wObs = ranks.slice(0, x.length).reduce((s, v) => s + v, 0);
  let le = 0, ge = 0, total = 0;
  const idx = [0, 1, 2, 3];
  const walk = (start: number, chosen: number[], sum: number) => {
    if (chosen.length === x.length) {
      total++;
      if (sum <= wObs + 1e-12) le++;
      if (sum >= wObs - 1e-12) ge++;
      return;
    }
    for (let i = start; i < pooled.length; i++) walk(i + 1, [...chosen, i], sum + ranks[i]);
  };
  walk(0, idx.slice(0, 0), 0);
  const pExactEnum = Math.min(1, 2 * Math.min(le, ge) / total);
  const rw = await evalNamedVector(
    `a<-wilcox.test(c(${x.join(",")}),c(${yv.join(",")}));b<-wilcox.test(c(${x.join(",")}),c(${yv.join(",")}),exact=FALSE);c(def=a$p.value,norm=b$p.value)`,
  );
  check(rw.def != null && Math.abs(rw.def - pExactEnum) < 1e-9, `Low196 R default matches exact enumeration (def=${rw.def} enum=${pExactEnum} norm=${rw.norm})`);
  check(rw.norm != null && Math.abs(rw.def! - rw.norm) > 1e-6, "Low196 R default differs from normal approximation on tied small sample");
  const dsSmall = readTable({ columns: ["", "A", "B"], rows: x.map((v, i) => [`r${i}`, `${v}`, `${yv[i]}`]) });
  const gSmall = [
    { name: "A", values: x },
    { name: "B", values: yv },
  ];
  const notesOfTwo = compareTwoGroupsSpec.notes as (p: unknown, g: unknown, c: unknown) => string;
  const noteSmall = notesOfTwo({ gaussian: false } as never, gSmall as never, dsSmall.columns);
  check(/exact conditional/.test(noteSmall), `Low196 small tied note says exact (got ...${noteSmall.slice(-160)})`);
  const big = Array.from({ length: 30 }, (_, i) => i % 5);
  const dsBig = readTable({
    columns: ["", "A", "B"],
    rows: big.map((v, i) => [`r${i}`, `${v}`, `${(i + 1) % 5}`]),
  });
  const noteBig = notesOfTwo(
    { gaussian: false } as never,
    [
      { name: "A", values: big },
      { name: "B", values: big.map((_, i) => (i + 1) % 5) },
    ] as never,
    dsBig.columns,
  );
  // Sweep 132: R's exact-conditional threshold is per-group (<50 each),
  // so this tied 30+30 case is exact — the old total-n expectation here
  // encoded the wrong threshold.
  check(/exact conditional/.test(noteBig), "Low196 tied 30+30 note says exact conditional (per-group threshold)");
}

// Low#205: Shapiro-Wilk guard is scale-safe for tiny scaled residuals.
{
  const xs = [1, 2, 3, 4, 5, 6].map((v) => v * 1e150);
  const noise = [1, -1, 2, -2, 1, -1];
  const ds = readTable({
    columns: ["", "X", "Y"],
    rows: xs.map((xv, i) => [`r${i}`, `${xv}`, `${i + 1 + 1e-13 * noise[i]}`]),
  });
  const cs = await checksOf("linear-regression", { forceOrigin: true } as never, ds.columns, { stats: [], groups: [] } as never);
  const norm = cs.find((c) => c.text.startsWith("Normality"))?.text ?? "";
  check(/Shapiro-Wilk/.test(norm) && !/not tested/.test(norm), `Low205 normality tested on tiny scaled residuals (got ${norm})`);
}

// Low#243: cancellation classification preserved through package errors.
{
  check(isCancellationError(new EvalCancelledError()), "Low243 EvalCancelledError classified");
  check(isCancellationError(new Error("Installing “pbkrtest” failed: The calculation was cancelled.")), "Low243 wrapped cancellation classified");
  check(!isCancellationError(new Error("network unreachable")), "Low243 network error not a cancellation");
  check(!isCancellationError(new Error("there is no package called pbkrtest")), "Low243 package-missing not a cancellation");
}

// Low#250: dummy generation reuses normalized keys (800 levels x 1600 rows fast + correct).
{
  const rows250 = Array.from({ length: 1600 }, (_, i) => [`r${i}`, `${i % 7}`, `L${i % 800}`]);
  const ds = readTable({ columns: ["", "Y", "Xcat"], rows: rows250 });
  const xcol = ds.columns.find((c) => c.name === "Xcat")!;
  const t0 = Date.now();
  const levels = levelsOnRows(xcol, rows250.map((_, i) => i));
  const sel = expandDesign([xcol], rows250.map((_, i) => i), true);
  const elapsed = Date.now() - t0;
  check(levels.length === 800, `Low250 levels discovered (got ${levels.length})`);
  check(!sel.error && sel.design.length === 799, `Low250 dummies built (got ${sel.design.length})`);
  const sum0 = sel.design[0].values.reduce((s, v) => s + v, 0);
  check(sum0 === 2, `Low250 dummy checksum (got ${sum0})`);
  check(elapsed < 3000, `Low250 fast enough (got ${elapsed}ms, was ~10.5s)`);
}

// Low#89: prism import-ceiling assertion is locale-aware (source contract;
// behavior under de_DE cannot be reproduced by pinning the default locale).
await run("Low89", () => {
  const prismTest = readFileSync(fileURLToPath(new URL("../prism.ts", import.meta.url)), "utf8");
  check(prismTest.includes("(50000).toLocaleString()"), "Low89 prism.ts assertion formats ceiling with toLocaleString()");
  check(!prismTest.includes('"50,000 import ceiling"'), "Low89 no hardcoded comma ceiling in prism.ts assertion");
});

console.log(`plane15/b: ${passed} passed, ${failed} failed`);
// webR workers keep the event loop alive after the summary; exit explicitly.
process.exit(failed > 0 ? 1 : 0);
