// Lane D (seq 772–778) statistics-correctness pins. Standalone:
//   node --import tsx tests/plane/stats-correctness.ts
// Oracles are hand calculations (closed forms under each case), not Titer's
// own output. Cases labelled FIX fail on the base commit and pass here;
// cases labelled ORACLE pin already-correct edge behaviour per family so a
// fix elsewhere cannot silently regress it. Package-backed cases (survival,
// multiple regression) need webr-repo/ served over localhost, as in
// tests/reference.ts; without it the file exits 2 (UNTESTABLE, matching
// tests/parity2/curve-fitting.ts) so the skipped pins cannot green the
// gate — set TITER_ALLOW_WEBR_SKIP=1 only where webR genuinely cannot
// run, to run the pure pins alone (sweep 129).
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runAnalysis } from "../../src/stats";
import { setPackageRepo, startR } from "../../src/stats/webr";
import type { AnalysisOutcome, AnalysisParams, AnalysisType } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";

const table = (
  columns: string[],
  rows: (string | number | null)[][],
  extra: Partial<TableData> = {},
): TableData => ({
  columns,
  rows: rows.map((row) => row.map((c) => (c === "" || c == null ? null : String(c)))),
  ...extra,
});
const col = (name: string, vals: (number | null)[]) => table(["Title", name], vals.map((v) => ["", v]));
const twoCol = (a: (number | null)[], b: (number | null)[]) =>
  table(["Title", "A", "B"], a.map((v, i) => ["", v, b[i] ?? null]));
const subjects = (groups: [number, number][][]) =>
  table(
    ["Title", "Time", ...groups.map((_, k) => `G${k + 1}`)],
    groups.flatMap((g, k) => g.map(([t, code]) => ["", t, ...groups.map((_, j) => (j === k ? code : null))])),
  );

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const near = (name: string, got: number | null | undefined, want: number, relTol = 1e-9) => {
  const tol = want === 0 ? 1e-12 : relTol * Math.abs(want);
  const ok = got != null && Math.abs(got - want) <= tol;
  check(name, ok, `(got ${got}, want ${want})`);
};
const stat = (o: AnalysisOutcome, label: string) =>
  "error" in o ? undefined : o.stats.find((s) => s.label === label)?.value;
const grp = (o: AnalysisOutcome, i = 0) => ("error" in o ? undefined : o.groups[i]);

await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
const repoReady = existsSync(`${REPO_DIR}MANIFEST.json`);
if (repoReady) {
  const repoServer = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split("?")[0]).replace(/^\/+/, "");
    const file = resolve(REPO_DIR, path);
    if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(readFileSync(file));
  });
  await new Promise<void>((r) => repoServer.listen(0, "127.0.0.1", r));
  setPackageRepo(`http://127.0.0.1:${(repoServer.address() as { port: number }).port}`, {
    allowCdnFallback: false,
  });
} else {
  console.log(
    process.env.TITER_ALLOW_WEBR_SKIP === "1"
      ? "SKIP webr-repo/ not built (TITER_ALLOW_WEBR_SKIP=1) — survival and multiple-regression pins skipped (not a pass)."
      : "UNTESTABLE: webr-repo/ not built — survival and multiple-regression pins did not run; exiting 2 after the pure pins. Set TITER_ALLOW_WEBR_SKIP=1 only where webR genuinely cannot run.",
  );
}
const run = (type: AnalysisType, data: TableData, params?: AnalysisParams) =>
  runAnalysis(type, data, params as never);

// ── 778 descriptive statistics ──────────────────────────────────────────
// FIX: [1,2,3]×10^160 — hand: mean 2e160, SD 1e160 (SD of 1,2,3), SEM
// 1e160/√3, CV 50, skew 0, kurtosis none at n=3 (G2 needs n>=4, seq963), quartiles are the
// extremes at n=3, geoMean 6^(1/3)×10^160, 95% CI mean ± qt(.975,2)·SEM.
// Base returned SD/SEM/CI/CV/skew/kurtosis null: R squares the deviations
// on the raw scale ((10^160)² overflows to Inf).
{
  const o = await run("descriptive-statistics", col("Y", [1e160, 2e160, 3e160]));
  const g = grp(o);
  near("778 desc 1e160 mean", g?.mean, 2e160);
  near("778 desc 1e160 sd", g?.sd, 1e160);
  near("778 desc 1e160 sem", g?.sem, 1e160 / Math.sqrt(3));
  near("778 desc 1e160 cv", g?.cv, 50);
  near("778 desc 1e160 skewness", g?.skewness, 0, 1e-9);
  check("778 desc 1e160 kurtosis null at n=3", g?.kurtosis == null, `(got ${g?.kurtosis})`);
  near("778 desc 1e160 q1", g?.q1, 1e160);
  near("778 desc 1e160 q3", g?.q3, 3e160);
  near("778 desc 1e160 geoMean", g?.geoMean, Math.cbrt(6) * 1e160, 1e-12);
  const half = 4.302652729749462 * (1e160 / Math.sqrt(3)); // qt(0.975, df=2)
  near("778 desc 1e160 ciLow", g?.ciLow, 2e160 - half);
  near("778 desc 1e160 ciHigh", g?.ciHigh, 2e160 + half);
}
// FIX: [1,2,3]×10^200 — same hand values at 10^200.
{
  const g = grp(await run("descriptive-statistics", col("Y", [1e200, 2e200, 3e200])));
  near("778 desc 1e200 sd", g?.sd, 1e200);
  near("778 desc 1e200 cv", g?.cv, 50);
}
// FIX: [1,2,3]×10^-160 — squared deviations underflow to subnormals on the
// raw scale (base SD was 9.99994e-161, 5.6e-6 relative off the exact 1e-160).
{
  const g = grp(await run("descriptive-statistics", col("Y", [1e-160, 2e-160, 3e-160])));
  near("778 desc 1e-160 sd", g?.sd, 1e-160, 1e-9);
  near("778 desc 1e-160 cv", g?.cv, 50, 1e-9);
}
// FIX: mixed magnitudes in one column, [1, 10^160, 3×10^160] — hand SD is
// sqrt(7/3)×10^160 (deviations −4/3, −1/3, +5/3 in units of 10^160; the 1
// is below double resolution beside them, as in any double computation).
{
  const g = grp(await run("descriptive-statistics", col("Y", [1, 1e160, 3e160])));
  near("778 desc mixed sd", g?.sd, Math.sqrt(7 / 3) * 1e160);
}
// FIX: per-group independence — an extreme column must not disturb an
// ordinary sibling (hand SDs 10^160 and 1).
{
  const o = await run(
    "descriptive-statistics",
    table(["Title", "Big", "Small"], [["", 1e160, 1], ["", 2e160, 2], ["", 3e160, 3]]),
  );
  near("778 desc mixed groups Big sd", grp(o, 0)?.sd, 1e160);
  near("778 desc mixed groups Small sd", grp(o, 1)?.sd, 1);
}
// FIX (cross-sign extremes; supersedes the L8 FINDING pin in
// tests/checks.ts, which asserted R's overflow blanks as-is and deferred
// scaling as "a method decision"): [1e308,-1e308] — hand SD is
// sqrt(2)·1e308, finite and representable; the range 2e308 is not
// representable and stays blank. [1e308,-1e308,1e308] — adjusted skewness
// G1 = -sqrt(3), kurtosis none at n=3 (deviations 2/3,-4/3,2/3 in units).
{
  const cross = grp(await run("descriptive-statistics", col("Y", [1e308, -1e308])));
  near("778 desc cross-sign sd", cross?.sd, Math.SQRT2 * 1e308, 1e-12);
  near("778 desc cross-sign sem", cross?.sem, 1e308, 1e-12);
  check("778 desc cross-sign range blank (2e308 unrepresentable)", cross?.range == null, `(got ${cross?.range})`);
  const cross3 = grp(await run("descriptive-statistics", col("Y", [1e308, -1e308, 1e308])));
  near("778 desc cross3 skewness", cross3?.skewness, -Math.sqrt(3), 1e-12);
  check("778 desc cross3 kurtosis null at n=3", cross3?.kurtosis == null, `(got ${cross3?.kurtosis})`);
}
// ORACLE (unchanged well-behaved): [1,2,3,4] — mean 2.5, SD sqrt(5/3),
// skew 0 by symmetry. Must stay bit-identical to the base result.
{
  const g = grp(await run("descriptive-statistics", col("Y", [1, 2, 3, 4])));
  near("778 desc ordinary mean", g?.mean, 2.5, 1e-12);
  near("778 desc ordinary sd", g?.sd, Math.sqrt(5 / 3), 1e-12);
  near("778 desc ordinary skewness", g?.skewness, 0, 1e-12);
}
// ORACLE: constant column — SD 0, CV 0, no skew/kurtosis (m2 = 0).
{
  const g = grp(await run("descriptive-statistics", col("Y", [5, 5, 5, 5])));
  near("778 desc constant sd", g?.sd, 0, 1e-12);
  check("778 desc constant skew null", g?.skewness == null, `(got ${g?.skewness})`);
}

// ── 773 correlation / regression ────────────────────────────────────────
// ORACLE: perfect line Y=2X+1 — slope exactly 2, R² 1.
{
  const o = await run(
    "linear-regression",
    table(["Title", "X", "Y"], [[1, 3], [2, 5], [3, 7], [4, 9], [5, 11]].map((r) => ["", ...r])),
    { forceOrigin: false } as never,
  );
  near("773 linreg perfect slope", stat(o, "Slope"), 2, 1e-9);
  near("773 linreg perfect R2", stat(o, "R squared"), 1, 1e-12);
}
// ORACLE (package): a duplicated predictor is exactly collinear — refused.
if (repoReady) {
  const o = await run(
    "multiple-regression",
    table(["Title", "Y", "X1", "X2"], [[1, 3, 1, 1], [2, 5, 2, 2], [3, 7, 3, 3], [4, 9, 4, 4], [5, 11, 5, 5]].map((r) => ["", ...r])),
    { dependent: "Y", predictors: ["X1", "X2"] } as never,
  );
  check("773 multreg collinear refused", "error" in o && /collinear/.test(o.error), JSON.stringify(o).slice(0, 200));
}

// ── 774 nonlinear ────────────────────────────────────────────────────────
// ORACLE: exact 4PL data (Bottom 0, Top 100, LogEC50 0, Hill 1.5) — the fit
// recovers Top and Hill to 1e-4.
{
  const lx = [-2, -1, 0, 1, 2];
  const exact = lx.map((x) => 100 / (1 + Math.pow(10, -x * 1.5)));
  const o = await run(
    "nonlinear-regression",
    table(["Title", "X", "Y"], lx.map((x, i) => ["", x, exact[i]])),
    { model: "sigmoidal-4pl-logx" } as never,
  );
  const coef = (term: string) =>
    "error" in o ? undefined : o.coefficients?.find((c) => c.term === term)?.estimate;
  near("774 4PL exact Top", coef("Top"), 100, 1e-6);
  near("774 4PL exact Hill", coef("Hill slope"), 1.5, 1e-6);
}

// ── 775 contingency ──────────────────────────────────────────────────────
// ORACLE: a zero row makes every expected count in it 0 (0/0) — refused.
{
  const o = await run("chi-square", twoCol([0, 5, 2], [0, 3, 4]), { test: "chi-square" } as never);
  check("775 chi zero row refused", "error" in o && /row 1 holds no counts/.test(o.error), JSON.stringify(o).slice(0, 200));
}
// ORACLE: Fisher two-sided P for [[0,5],[3,4]] by hand — hypergeometric
// numerators over C(12,5)=792 are 126, 378, 252, 36; two-sided sums the
// probabilities ≤ the observed 126/792: (126+36)/792 = 0.20454545…
{
  const o = await run("chi-square", twoCol([0, 3], [5, 4]), { test: "fisher" } as never);
  near("775 fisher zero-cell P", stat(o, "P value (Fisher's exact test)"), 162 / 792, 1e-12);
}

// ── 776 rank tests ───────────────────────────────────────────────────────
// ORACLE: all values identical / all paired differences zero — refused
// with the cause named, never a silent P.
{
  const mw = await run("compare-two-groups", twoCol([5, 5, 5], [5, 5, 5]), {
    paired: false, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  check("776 mann-whitney identical refused", "error" in mw && /nothing to compare/.test(mw.error), JSON.stringify(mw).slice(0, 200));
  const wx = await run("compare-two-groups", twoCol([1, 2, 3], [1, 2, 3]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  check("776 wilcoxon zero diffs refused", "error" in wx && /no difference to rank/.test(wx.error), JSON.stringify(wx).slice(0, 200));
}

// ── 777 ANOVA ────────────────────────────────────────────────────────────
// ORACLE: A=[1], B=[2,3,4], C=[5,6,7] — grand mean 4, SSB 9+3+12=24,
// SSW 0+2+2=4, F=(24/2)/(4/4)=12 on (2,4); F(2,4) survival at 12 is
// (1+2·12/4)^-2 = 1/49.
{
  const o = await run(
    "anova",
    table(["Title", "A", "B", "C"], [["", 1, 2, 5], ["", null, 3, 6], ["", null, 4, 7]]),
    { posthoc: "none", equalSd: true } as never,
  );
  near("777 anova n1-group F", stat(o, "F"), 12, 1e-9);
  near("777 anova n1-group P", stat(o, "P value"), 1 / 49, 1e-9);
}

// ── 772 survival ─────────────────────────────────────────────────────────
// ORACLE (package): G1 events at 5,8; G2 censored at 3,9. At t=5 the risk
// sets are 2 vs 1 (the t=3 censoring has left), at t=8 they are 1 vs 1:
// O−E = 1/3+1/2 = 5/6, V = 2/9+1/4 = 17/36, chi² = (25/36)/(17/36) = 25/17.
if (repoReady) {
  const o = await run(
    "survival",
    subjects([[[5, 1], [8, 1]], [[3, 0], [9, 0]]]),
    { curveTest: "logrank", correction: "none" } as never,
  );
  near("772 logrank one-group-no-events chi", stat(o, "Chi-square"), 25 / 17, 1e-9);
  const none = await run(
    "survival",
    subjects([[[5, 0], [8, 0]], [[3, 0], [9, 0]]]),
    { curveTest: "logrank", correction: "none" } as never,
  );
  check("772 survival all-censored refused", "error" in none && /No events/.test(none.error), JSON.stringify(none).slice(0, 200));
}

// ── 965 coefficient CIs + unreachable-P rank warnings ────────────────────
// ORACLE (package): orthogonal 2-predictor design, Y = 1 + 2·X1 + 3·X2 + e
// with e orthogonal to both predictors, so estimates are exactly 1/2/3.
// SSE = 8·0.01 = 0.08 on 5 df, MSE = 0.016; slope SE = sqrt(0.016/2),
// intercept SE = sqrt(0.016·0.375). 95% CI = estimate ± qt(0.975,5)·SE
// with qt(0.975,5) = 2.5705818366147395 (R confint's interval).
if (repoReady) {
  const rows965 = [
    [1.1, 0, 0], [3.9, 0, 1], [3.1, 1, 0], [5.9, 1, 1],
    [0.9, 0, 0], [4.1, 0, 1], [2.9, 1, 0], [6.1, 1, 1],
  ];
  const o = await run(
    "multiple-regression",
    table(["Title", "Y", "X1", "X2"], rows965.map((r) => ["", ...r])),
    { dependent: "Y", predictors: ["X1", "X2"] } as never,
  );
  const coef965 = (term: string) =>
    "error" in o ? undefined : o.coefficients?.find((c) => c.term === term);
  const tcrit5 = 2.5705818366147395;
  near("965 multreg intercept estimate", coef965("Intercept")?.estimate, 1, 1e-9);
  near("965 multreg X1 estimate", coef965("X1")?.estimate, 2, 1e-9);
  near("965 multreg X1 SE", coef965("X1")?.stdError, Math.sqrt(0.008), 1e-9);
  near("965 multreg X1 CI low", coef965("X1")?.low, 2 - tcrit5 * Math.sqrt(0.008), 1e-9);
  near("965 multreg X1 CI high", coef965("X1")?.high, 2 + tcrit5 * Math.sqrt(0.008), 1e-9);
  near(
    "965 multreg intercept CI low",
    coef965("Intercept")?.low,
    1 - tcrit5 * Math.sqrt(0.006),
    1e-9,
  );
  near("965 multreg X2 CI high", coef965("X2")?.high, 3 + tcrit5 * Math.sqrt(0.008), 1e-9);
}
// ORACLE: exact rank floors. Mann-Whitney 3v3 separated: smallest
// two-sided P = 2/C(6,3) = 0.1 (warn); 4v4: 2/C(8,4) = 2/70 < 0.05
// (no warn). Wilcoxon 5 non-zero differences: 2/2^5 = 0.0625 (warn);
// 6: 2/2^6 = 0.03125 (no warn). Seq 970 superseded the tied case: R 4.6
// computes the exact conditional P value with tied |differences| too,
// so five tied same-sign differences (P = 0.0625) warn as well.
{
  const notes965 = (o: AnalysisOutcome) => ("error" in o ? "" : o.notes);
  const mw33 = await run("compare-two-groups", twoCol([7, 8, 9], [1, 2, 3]), {
    paired: false, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("965 MW 3v3 separated P", stat(mw33, "P value"), 0.1, 1e-12);
  check(
    "965 MW 3v3 warns unreachable",
    /cannot reach P < 0\.05/.test(notes965(mw33)) && /smallest P value these sample sizes allow is 0\.1/.test(notes965(mw33)),
    notes965(mw33),
  );
  const mw44 = await run("compare-two-groups", twoCol([5, 6, 7, 8], [1, 2, 3, 4]), {
    paired: false, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("965 MW 4v4 separated P", stat(mw44, "P value"), 2 / 70, 1e-12);
  check("965 MW 4v4 no warning", !/cannot reach P/.test(notes965(mw44)), notes965(mw44));
  const mw33one = await run("compare-two-groups", twoCol([7, 8, 9], [1, 2, 3]), {
    paired: false, gaussian: false, equalVariance: false, ratio: false, tails: "greater",
  } as never);
  near("965 MW 3v3 one-sided P", stat(mw33one, "P value"), 0.05, 1e-12);
  check("965 MW 3v3 one-sided floor 0.05 no warning", !/cannot reach P/.test(notes965(mw33one)), notes965(mw33one));
  const wx5 = await run("compare-two-groups", twoCol([2, 3, 4, 5, 6], [1, 1, 1, 1, 1]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("965 wilcoxon 5 pairs P", stat(wx5, "P value"), 0.0625, 1e-12);
  check(
    "965 wilcoxon 5 pairs warns unreachable",
    /cannot reach P < 0\.05/.test(notes965(wx5)) && /0\.0625/.test(notes965(wx5)),
    notes965(wx5),
  );
  const wx6 = await run("compare-two-groups", twoCol([2, 3, 4, 5, 6, 7], [1, 1, 1, 1, 1, 1]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  near("965 wilcoxon 6 pairs P", stat(wx6, "P value"), 0.03125, 1e-12);
  check("965 wilcoxon 6 pairs no warning", !/cannot reach P/.test(notes965(wx6)), notes965(wx6));
  const wxTied = await run("compare-two-groups", twoCol([2, 2, 2, 2, 2], [1, 1, 1, 1, 1]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  check(
    "970 wilcoxon tied diffs warn unreachable (exact conditional)",
    /cannot reach P < 0\.05/.test(notes965(wxTied)) && /exact conditional/.test(notes965(wxTied)),
    notes965(wxTied),
  );
  const os5 = await run("one-sample-t", col("Y", [1, 2, 3, 4, 5]), {
    hypotheticalValue: 0, tails: "two-sided", gaussian: false,
  } as never);
  check(
    "965 one-sample wilcoxon n=5 warns unreachable",
    /cannot reach P < 0\.05/.test(notes965(os5)) && /0\.0625/.test(notes965(os5)),
    notes965(os5),
  );
  const os6 = await run("one-sample-t", col("Y", [1, 2, 3, 4, 5, 6]), {
    hypotheticalValue: 0, tails: "two-sided", gaussian: false,
  } as never);
  check("965 one-sample wilcoxon n=6 no warning", !/cannot reach P/.test(notes965(os6)), notes965(os6));
}

// ── Sweep 163: Wilcoxon zero-difference floor, MLR CI overflow,
// ROC hex score + positive normalization ─────────────────────────
// FIX: 5 non-zero differences + 1 zero. Seq 970 oracle: R 4.6
// computes the exact conditional P with zeros dropped (reported
// P = 0.0625 here, verified against the runner), so the warning
// quotes the exact floor 0.0625 as the smallest P these sizes
// allow — never suppressed. Same one-sample.
{
  const notes163 = (o: AnalysisOutcome) => ("error" in o ? "" : o.notes);
  const wxZero = await run("compare-two-groups", twoCol([2, 3, 4, 5, 6, 1], [1, 1, 1, 1, 1, 1]), {
    paired: true, gaussian: false, equalVariance: false, ratio: false, tails: "two-sided",
  } as never);
  check(
    "163 wilcoxon 5 nonzero + 1 zero warns quoting exact floor",
    /cannot reach P < 0\.05/.test(notes163(wxZero)) &&
      /smallest P value these sample sizes allow is 0\.0625/.test(notes163(wxZero)) &&
      stat(wxZero, "P value") === 0.0625,
    notes163(wxZero),
  );
  const osZero = await run("one-sample-t", col("Y", [0, 1, 2, 3, 4, 5]), {
    hypotheticalValue: 0, tails: "two-sided", gaussian: false,
  } as never);
  check(
    "163 one-sample wilcoxon 5 nonzero + 1 zero warns quoting exact floor",
    /cannot reach P < 0\.05/.test(notes163(osZero)) &&
      /smallest P value these sample sizes allow is 0\.0625/.test(notes163(osZero)) &&
      stat(osZero, "Y — P value") === 0.0625,
    notes163(osZero),
  );
  // FIX: ROC hex score dropped (parseCell) and positive "1.0"
  // normalized to the "1" class. Pairs: neg {0.2}, pos {0.8,0.9}
  // (the 0x10 row dropped) — AUC 1, N negative 1. Base: positive
  // "1.0" errored outright.
  const roc163 = await run(
    "roc-curve",
    table(["Title", "Truth", "Score"], [["", "0", "0x10"], ["", "0", "0.2"], ["", "1", "0.8"], ["", "1", "0.9"]]),
    { truth: "Truth", score: "Score", positive: "1.0" } as never,
  );
  near("163 roc hex dropped AUC", stat(roc163, "AUC"), 1, 1e-12);
  near("163 roc hex dropped N negative", stat(roc163, "N negative"), 1, 1e-12);
}
// FIX (package): MLR CI bound at extreme scale. Orthogonal design
// (965 pattern) with Y0 = 0.6 − 1.2·X1 + e, e = ±sqrt(0.8)
// orthogonal to X1/X2, scaled by 1e308: X1 estimate −1.2e308,
// SE 0.8e308, df 5, tcrit 2.5705818366147395. tcrit·SE overflows
// on the rescaled values, but the upper bound
// (−1.2 + 2.5705818366147395·0.8)e308 = 0.8564654692917916e308 is
// representable; the lower bound is not and stays null.
if (repoReady) {
  const e163 = Math.sqrt(0.8);
  const rows163: [number, number, number][] = [
    [0.6 + e163, 0, 0], [0.6 - e163, 0, 1], [0.6 - 1.2 + e163, 1, 0], [0.6 - 1.2 - e163, 1, 1],
    [0.6 - e163, 0, 0], [0.6 + e163, 0, 1], [0.6 - 1.2 - e163, 1, 0], [0.6 - 1.2 + e163, 1, 1],
  ];
  const o163 = await run(
    "multiple-regression",
    table(["Title", "Y", "X1", "X2"], rows163.map(([y, x1, x2]) => ["", y * 1e308, x1, x2])),
    { dependent: "Y", predictors: ["X1", "X2"] } as never,
  );
  const x1_163 = "error" in o163 ? undefined : o163.coefficients?.find((c) => c.term === "X1");
  near("163 multreg extreme X1 estimate", x1_163?.estimate, -1.2e308, 1e-9);
  near("163 multreg extreme X1 SE", x1_163?.stdError, 0.8e308, 1e-9);
  near("163 multreg extreme X1 CI high representable", x1_163?.high, 0.8564654692917916e308, 1e-9);
  check("163 multreg extreme X1 CI low unrepresentable null", x1_163?.low == null, `(got ${x1_163?.low})`);
}

console.log(`\nstats-correctness: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : !repoReady && process.env.TITER_ALLOW_WEBR_SKIP !== "1" ? 2 : 0);
