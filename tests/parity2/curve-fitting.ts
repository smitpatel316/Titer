/// <reference types="node" />
// Parity2 lane L1 (curve fitting) pins: the multi-model AICc comparison
// (compareModels) — every candidate model on a table gets its AICc,
// ΔAICc from the best and its Akaike weight, not just the chosen model.
//
// References are hand-computed (Python/mpmath-free closed forms evaluated
// independently of the TS code, embedded below as literals):
//   AICc = n·ln(SS/n) + 2K + 2K(K+1)/(n−K−1), K = p + 1
//     (Hurvich & Tsai 1989; Burnham & Anderson 2002, §2.3)
//   Δᵢ = AICcᵢ − min AICc;  wᵢ = exp(−Δᵢ/2) / Σⱼ exp(−Δⱼ/2)
//     (Burnham & Anderson 2002, §2.9)
// Tolerance 1e-9 relative on the pure arithmetic; the R-backed section
// recomputes AICc/Δ/weights from the reported sums of squares with an
// independent in-test implementation and compares at 1e-9 relative.
//
// Run: node --import tsx tests/parity2/curve-fitting.ts
// On the base commit this pin FAILS (compareModels / aiccComparisonTable
// do not exist); on the lane head it passes. If webR cannot boot the file
// exits 2 (UNTESTABLE, matching tests/stress/analyses-ceiling.ts) so a
// webR boot regression cannot green the gate; set TITER_ALLOW_WEBR_SKIP=1
// only in an environment that genuinely has no webR, to run the pure
// pins alone (sweep 128).
import { ok, strictEqual } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { aiccComparisonTable } from "../../src/stats/xy/nonlinear-regression";
import { runAnalysis } from "../../src/stats";
import { PARAM_KEYS_BY_ANALYSIS, validateAnalysisParams } from "../../src/lib/project-file";
import type { TableData } from "../../src/store/types";

const relClose = (actual: number | null | undefined, expected: number, what: string) => {
  ok(actual != null && Number.isFinite(actual), `${what}: expected a number, got ${actual}`);
  const tol = 1e-9 * Math.max(1, Math.abs(expected));
  ok(Math.abs(actual! - expected) <= tol, `${what}: got ${actual}, want ${expected} (tol ${tol})`);
};

// ── Pure arithmetic: hand-computed references (n = 20) ────────────────────
// p=4 (K=5), SS=40: 20·ln2 + 10 + 60/14; p=3 (K=4), SS=55: 20·ln2.75 + 8 +
// 40/15; p=5 (K=6), SS=90: 20·ln4.5 + 12 + 84/13.
const table = aiccComparisonTable([
  { ss: 40, n: 20, p: 4 },
  { ss: 55, n: 20, p: 3 },
  { ss: 90, n: 20, p: 5 },
]);
relClose(table[0].aicc, 28.148657896913193, "AICc SS=40 p=4");
relClose(table[1].aicc, 30.898684900236265, "AICc SS=55 p=3");
relClose(table[2].aicc, 48.543086397063945, "AICc SS=90 p=5");
relClose(table[0].delta, 0, "Δ best");
relClose(table[1].delta, 2.7500270033230727, "Δ second");
relClose(table[2].delta, 20.394428500150752, "Δ third");
relClose(table[0].weight, 0.7981652058669114, "weight best");
relClose(table[1].weight, 0.20180504331501686, "weight second");
relClose(table[2].weight, 2.9750818071812418e-05, "weight third");
relClose(table.reduce((s, r) => s + (r.weight ?? 0), 0), 1, "weights sum to 1");

// Log-Y Jacobian: AICc on the raw-Y scale adds 2·Σln y.
const logY = aiccComparisonTable([
  { ss: 10, n: 12, p: 2, aiccAdjust: 2 * 12 * Math.log(3) },
  { ss: 10, n: 12, p: 2 },
]);
relClose(logY[0].aicc, 6.812141318472545 + 24 * Math.log(3), "log-Y adjusted AICc");
relClose(logY[1].aicc, 6.812141318472545, "raw-Y AICc");

// Undefined correction (n − K − 1 ≤ 0): nulls, no weight, others unaffected.
const thin = aiccComparisonTable([
  { ss: 5, n: 6, p: 5 },
  { ss: 40, n: 20, p: 4 },
]);
strictEqual(thin[0].aicc, null, "thin-sample AICc must be null");
strictEqual(thin[0].weight, null, "thin-sample weight must be null");
relClose(thin[1].weight, 1, "sole defined model takes all weight");

// Sweep 128: a perfect fit (SS = 0) has AICc = −∞ and wins the table —
// it was mapped to null (no AICc, no Δ, no weight), so an exactly-fitting
// candidate lost to an imperfect one.
const perfect = aiccComparisonTable([
  { ss: 0, n: 20, p: 2 },
  { ss: 40, n: 20, p: 4 },
]);
strictEqual(perfect[0].aicc, -Infinity, "perfect fit AICc is −∞");
strictEqual(perfect[0].delta, 0, "perfect fit Δ = 0");
strictEqual(perfect[0].weight, 1, "perfect fit takes all the weight");
strictEqual(perfect[1].delta, Infinity, "imperfect model is infinitely behind a perfect fit");
strictEqual(perfect[1].weight, 0, "imperfect model weight 0 behind a perfect fit");
// Two perfect fits tie and split the weight; a log-Y adjustment cannot
// move −∞.
const perfectPair = aiccComparisonTable([
  { ss: 0, n: 20, p: 2 },
  { ss: 0, n: 20, p: 4, aiccAdjust: 12.5 },
  { ss: 40, n: 20, p: 4 },
]);
strictEqual(perfectPair[0].delta, 0, "tied perfect fit Δ = 0 (first)");
strictEqual(perfectPair[1].aicc, -Infinity, "log-Y perfect fit AICc stays −∞");
strictEqual(perfectPair[1].delta, 0, "tied perfect fit Δ = 0 (second)");
relClose(perfectPair[0].weight, 0.5, "tied perfect fits split the weight (first)");
relClose(perfectPair[1].weight, 0.5, "tied perfect fits split the weight (second)");
strictEqual(perfectPair[2].weight, 0, "imperfect model weight 0 behind tied perfect fits");
// …but the undefined-correction null behaviour is kept even at SS = 0.
const perfectThin = aiccComparisonTable([
  { ss: 0, n: 4, p: 3 },
  { ss: 40, n: 20, p: 4 },
]);
strictEqual(perfectThin[0].aicc, null, "perfect fit with n − K − 1 ≤ 0 keeps null AICc");
strictEqual(perfectThin[0].weight, null, "perfect fit with n − K − 1 ≤ 0 keeps null weight");
relClose(perfectThin[1].weight, 1, "sole defined model takes all weight (perfect-thin)");

// ── Persistence surface: the param survives file/MCP validation ──────────
ok(
  PARAM_KEYS_BY_ANALYSIS["nonlinear-regression"].includes("compareModels"),
  "compareModels must be a persisted nonlinear-regression key",
);
const validated = validateAnalysisParams("nonlinear-regression", {
  model: "quadratic",
  compareModels: ["line", "cubic"],
});
ok(validated.errors.length === 0, `compareModels must validate: ${JSON.stringify(validated)}`);
const retained = (validated as { params?: { compareModels?: string[] } }).params;
ok(retained?.compareModels?.join(",") === "line,cubic", `compareModels retained: ${JSON.stringify(retained)}`);

// ── Runner validation (no R needed: refused before any eval) ─────────────
const xyTable: TableData = {
  columns: ["Title", "X", "Y"],
  rows: Array.from({ length: 12 }, (_, i) => ["", String(i + 1), String((i + 1) ** 2)]),
};
const expectError = async (params: Record<string, unknown>, needle: string, what: string) => {
  const out = await runAnalysis("nonlinear-regression", xyTable, params as never);
  ok("error" in out && out.error.includes(needle), `${what}: got ${JSON.stringify(out).slice(0, 200)}`);
};
await expectError(
  { y: "Y", model: "quadratic", compareModels: ["quadratic"] },
  "different from the primary",
  "primary repeated in compareModels refused",
);
await expectError(
  { y: "Y", model: "quadratic", compareModels: ["line", "line"] },
  "once",
  "duplicate candidate refused",
);
await expectError(
  { y: "Y", model: "quadratic", compareModels: [] },
  "at least one model",
  "empty compareModels refused",
);
await expectError(
  { y: "Y", model: "quadratic", compareModel: "line", compareModels: ["cubic"] },
  "not both at once",
  "compareModel + compareModels refused",
);
await expectError(
  { y: "Y", model: "quadratic", compareModels: ["user-defined"] },
  "can't be a comparison model",
  "user-defined candidate refused",
);
// Sweep 128: profile CIs + the several-model comparison refused loudly,
// like the pairwise compareModel path — not silently downgraded to Wald.
await expectError(
  { y: "Y", model: "quadratic", compareModels: ["line"], ciMethod: "profile" },
  "Profile-likelihood",
  "profile CI + compareModels refused",
);

// ── R-backed fit: seeded quadratic truth, three candidate models ─────────
// Deterministic noise (LCG) so the fixture is stable across runs.
const lcg = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648 - 0.5;
};
const rand = lcg(42);
const fitTable: TableData = {
  columns: ["Title", "X", "Y"],
  rows: Array.from({ length: 20 }, (_, i) => {
    const x = i + 1;
    return ["", String(x), String(3 + 2 * x + 0.7 * x * x + rand() * 4)];
  }),
};

let rRan = false;
try {
  const { startR } = await import("../../src/stats/webr");
  // Boot can hang (not just fail) where webR's package repo is unreachable —
  // race it so the pin reports an honest SKIP instead of stalling forever.
  await Promise.race([
    startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url))),
    new Promise((_, reject) => setTimeout(() => reject(new Error("webR boot timed out after 90s")), 90_000)),
  ]);
  rRan = true;
} catch (err) {
  const why = err instanceof Error ? err.message : err;
  if (process.env.TITER_ALLOW_WEBR_SKIP === "1") {
    console.log(`SKIP webR section (TITER_ALLOW_WEBR_SKIP=1; webR did not boot): ${why}`);
  } else {
    console.error(
      `UNTESTABLE in this environment: webR did not boot (${why}) — the R-backed compareModels pins did not run. ` +
        "Set TITER_ALLOW_WEBR_SKIP=1 only where webR genuinely cannot run.",
    );
    process.exit(2);
  }
}

if (rRan) {
  const out = await runAnalysis("nonlinear-regression", fitTable, {
    y: "Y",
    model: "quadratic",
    compareModels: ["line", "cubic"],
  } as never);
  if ("error" in out) throw new Error(`compareModels fit failed: ${out.error}`);
  const stats = out.stats ?? [];
  const row = (label: string) => stats.find((s) => s.label === label)?.value;
  // Independent recomputation from the reported sums of squares.
  const models = [
    { label: "Second order polynomial (quadratic)", p: 3 },
    { label: "Line", p: 2 },
    { label: "Third order polynomial (cubic)", p: 4 },
  ];
  const aiccOf = (ss: number, p: number) => {
    const K = p + 1;
    const n = 20;
    return n * Math.log(ss / n) + 2 * K + (2 * K * (K + 1)) / (n - K - 1);
  };
  const sss = models.map((m) => row(`Sum of squares (${m.label})`));
  ok(sss.every((v) => v != null), `every candidate reports its SS: ${JSON.stringify(sss)}`);
  const aiccs = models.map((m, i) => aiccOf(sss[i]!, m.p));
  const best = Math.min(...aiccs);
  const weights = aiccs.map((a) => Math.exp(-(a - best) / 2));
  const wSum = weights.reduce((s, w) => s + w, 0);
  models.forEach((m, i) => {
    relClose(row(`AICc (${m.label})`), aiccs[i], `AICc ${m.label}`);
    relClose(row(`ΔAICc (${m.label})`), aiccs[i] - best, `ΔAICc ${m.label}`);
    relClose(row(`Akaike weight (${m.label})`), weights[i] / wSum, `weight ${m.label}`);
  });
  // The quadratic truth must win this fixture (line underfits badly).
  ok((row("ΔAICc (Second order polynomial (quadratic))") ?? 99) < 2, "quadratic truth within ΔAICc 2 of best");
  ok((row("ΔAICc (Line)") ?? 0) > 2, "line is ΔAICc > 2 behind on quadratic data");
  console.log("PASS webR compareModels section");
}

console.log("curve-fitting pins PASS");
// A raced/hung webR worker would otherwise keep the event loop alive.
process.exit(0);
