/// <reference types="node" />
// Sweep 134 pins, graphs-stats lane: gamma Q at huge shapes, F CDF with
// both dfs huge, inset bar hover in the graph view, materialize
// relocation past the row cap, prettyBreaks at MAX_VALUE / bin-width
// cap, residual-SD underflow in the linear-regression R code.
// Standalone:
//   node --import tsx tests/sweep134/graphs-stats.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
import { readFileSync } from "node:fs";
import { ok, strictEqual } from "node:assert/strict";
import {
  centralFCdf,
  regularizedIncompleteGammaP,
  regularizedIncompleteGammaQ,
} from "../../src/stats/distributions";
import { computeFrequencyBins, prettyBreaks } from "../../src/stats/column/frequency-distribution";
import { materializeNormalized } from "../../src/lib/materialize-result";
import { linearRegressionSpec } from "../../src/stats/xy/linear-regression";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const near = (a: number, b: number, tol: number, msg: string) =>
  ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// ── 1: gamma Q just past a+1 at huge shapes ──────────────────────────
check("gamma Q/P at a=1e12, x=a+1 stay probabilities near 1/2", () => {
  const q = regularizedIncompleteGammaQ(1e12, 1e12 + 1);
  const p = regularizedIncompleteGammaP(1e12, 1e12 + 1);
  ok(q > 0.49 && q < 0.5, `Q in (0.49, 0.5), got ${q} (base read 23.6)`);
  ok(p > 0.5 && p < 0.51, `P in (0.5, 0.51), got ${p} (base read -22.6)`);
  near(p + q, 1, 1e-9, "P + Q = 1");
  // Controls: ordinary shapes and the far tail keep the fraction.
  near(regularizedIncompleteGammaQ(1, 2), Math.exp(-2), 1e-12, "Q(1,2) = e^-2");
  ok(regularizedIncompleteGammaQ(1e12, 1e12 + 5e6) < 1e-6, "far tail still tiny");
});

// ── 2: F CDF with both dfs huge ──────────────────────────────────────
check("F CDF at df1=df2=1e16: median 1 reads 0.5", () => {
  near(centralFCdf(1, 1e16, 1e16), 0.5, 1e-9, "median (base read ~0.6)");
  // log F SD is sqrt(4/df) = 2e-8 here, so x = e^{2e-8} is +1 SD.
  near(centralFCdf(Math.exp(2e-8), 1e16, 1e16), 0.8413447460685429, 1e-6, "+1 SD");
  near(centralFCdf(Math.exp(-2e-8), 1e16, 1e16), 1 - 0.8413447460685429, 1e-6, "-1 SD");
  // Control: ordinary dfs keep the beta route.
  near(centralFCdf(1, 10, 10), 0.5, 1e-12, "F(1;10,10) = 0.5");
});

// ── 3: graph-view inset copies carry bar hover ───────────────────────
check("graph view: applyBarHover runs before the pre-mask capture", () => {
  const s = src("views/graphs/graph-view.tsx");
  const capture = s.indexOf("const preMaskData = fig.data;");
  const hover = s.lastIndexOf("applyBarHover(fig);", capture);
  ok(capture > 0 && hover > 0 && hover < capture, "bar hover precedes preMaskData so inset copies carry it");
});

// ── 4: materialize duplicate at the row cap is not dropped ──────────
check("materialize: duplicate sourceIndex at MAX-1 wraps, both rows kept", () => {
  const out = materializeNormalized({
    column: "Y",
    method: "largest",
    reference: 1,
    asPercent: false,
    referenceDescription: "",
    rows: [
      { row: "a", normalized: 11, sourceIndex: 999_999 },
      { row: "b", normalized: 22, sourceIndex: 999_999 },
    ],
  } as never);
  const values = out.table.rows.map((r) => r[1]).filter((v) => v !== null);
  strictEqual(values.length, 2, `both rows materialized, got ${JSON.stringify(values)}`);
  ok(values.includes("11") && values.includes("22"), "both values present");
});

// ── 5: prettyBreaks degenerate at MAX_VALUE; bin width cap ─────────
check("prettyBreaks: degenerate MAX_VALUE span has distinct breaks", () => {
  for (const breaks of [
    prettyBreaks(Number.MAX_VALUE, Number.MAX_VALUE, 5),
    prettyBreaks(-Infinity, Number.MAX_VALUE, 5),
    prettyBreaks(Number.MAX_VALUE, 0, 5),
  ]) {
    strictEqual(breaks.length, 2, "two breaks");
    ok(breaks[0]! < breaks[1]!, `distinct ascending breaks, got ${breaks}`);
    ok(breaks.every(Number.isFinite), "finite breaks");
  }
  const bins = computeFrequencyBins([-1e308, 1e308], { binMode: "count", binCount: 1 } as never);
  ok(Number.isFinite(bins.binWidth), `reported bin width finite, got ${bins.binWidth}`);
});

// ── 6: residual SD underflow takes the log form ─────────────────────
check("linear regression R code: rsd log fallback covers underflow", () => {
  const code = linearRegressionSpec.rCode!(
    [
      { name: "X", values: [1, 2, 3] },
      { name: "Y", values: [2, 4, 5] },
    ] as never,
    undefined as never,
  );
  ok(code.includes("abs(s$sigma*"), "underflow gate on the sigma*scale product");
  ok(code.includes("log(s$sigma)"), "log form present");
});

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
