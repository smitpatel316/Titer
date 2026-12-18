/// <reference types="node" />
// Check-in-R slice 2 (seq951 fallthrough, lane plane28/D) pins. FAIL on base
// (plane27/seq941-checkinr head 44f53f22): the slice-2 families below are
// refused there (Mann-Whitney/Wilcoxon, Welch's ANOVA, the correlation
// matrix, weighted lines, Baptista–Pike Fisher runs) and
// `correlation-matrix` is not a Check-in-R test type. PASS on head.
//
// Pure pins: per-family quantities/code shape, determinism, slice-3 refusals
// (Gehan/trend survival, multi-Y and compare-slopes regression, lognormal t,
// fixed-point and replicates-averaged lines), and PASS/perturbed-FAIL through
// the real comparison with a fake evaluator.
// Real-webR leg: each slice-2 family actually runs in webR (`runAnalysis`
// produces Titer's numbers, `prepareCheckInR` builds the pair, `runCheckInR`
// recomputes through the engine) and must verdict PASS overall, then FAIL
// when one expected value is perturbed against the real R values. Plus the
// exported Mann–Whitney script itself run in R (webR FS + read.csv).
// Standalone: `node --import tsx tests/plane28/checkin-r.ts`
// (npm run test:plane28).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  compareCheckInR,
  prepareCheckInR,
  type CheckInRBundle,
} from "../../src/lib/checkin-r";
import { readTable, setColumns, type Dataset } from "../../src/lib/dataset";
import type { AnalysisResult, AnalysisParams } from "../../src/stats/types";
import { runAnalysis } from "../../src/stats";
import { runCheckInR } from "../../src/stats/checkin-r";
import { setPackageRepo, startR } from "../../src/stats/webr";
import type { TableData } from "../../src/store/types";

let pass = 0;
const failed: string[] = [];
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed.push(name);
    console.log(`FAIL - ${name}\n  ${err instanceof Error ? err.message : String(err)}`);
  }
}

const table = (columns: string[], rows: (string | null)[][]): TableData =>
  ({ columns, rows }) as unknown as TableData;

const columnsOf = (data: TableData, params?: { sets?: string[] }): Dataset["columns"] => {
  const ds = readTable(data);
  return params?.sets ? setColumns(ds, params.sets) : ds.columns;
};

const mustBundle = (b: ReturnType<typeof prepareCheckInR>): CheckInRBundle => {
  if ("error" in b) throw new Error(b.error);
  return b;
};

const stubResult = (over: Partial<AnalysisResult>): AnalysisResult =>
  ({
    testType: "compare-two-groups",
    subtitle: "stub",
    stats: [],
    groups: [],
    notes: "",
    ...over,
  }) as AnalysisResult;

const tData = table(
  ["Title", "A", "B"],
  [
    ["", "1", "5"],
    ["", "2", "6"],
    ["", "3", "7"],
  ],
);
const npStats = [
  { label: "Test statistic", value: 23 },
  { label: "P value", value: 0.03 },
  { label: "Hodges-Lehmann difference", value: -2.4 },
  { label: "Median difference", value: -2.5 },
];

// ── Pure pins ────────────────────────────────────────────────────────────────

await check("Mann-Whitney bundle: quantities, wilcox.test code, determinism", () => {
  const params = { paired: false, gaussian: false, tails: "two-sided", effectSizes: true };
  const mk = (createdAt: string) =>
    mustBundle(
      prepareCheckInR({
        result: stubResult({ subtitle: "Mann-Whitney test", stats: npStats }),
        columns: columnsOf(tData),
        params,
        createdAt,
      }),
    );
  const bundle = mk("2026-01-01T00:00:00.000Z");
  deepStrictEqual(
    bundle.quantities.map((v) => [v.key, v.label, v.kind, v.expected]),
    [
      ["test_statistic", "Test statistic", "statistic", 23],
      ["p_value", "P value", "pvalue", 0.03],
      ["hodges_lehmann", "Hodges-Lehmann difference", "estimate", -2.4],
      ["median_difference", "Median difference", "estimate", -2.5],
    ],
  );
  ok(bundle.webRCode.includes('wilcox.test(dat$value[dat$group == lvl[1]], dat$value[dat$group == lvl[2]], alternative="two.sided", conf.int=TRUE)'));
  ok(bundle.script.includes("Mann–Whitney"));
  const again = mk("2027-06-06T06:06:06.000Z");
  const norm = (s: string) => s.replace(/^# Created: .*$/m, "# Created: <normalized>");
  strictEqual(norm(bundle.script), norm(again.script));
  strictEqual(bundle.csv, again.csv);
  strictEqual(bundle.webRCode, again.webRCode);
});

await check("Wilcoxon paired bundle uses paired=TRUE on complete pairs", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({ subtitle: "Wilcoxon matched-pairs signed rank test", stats: npStats }),
      columns: columnsOf(table(["Title", "Before", "After"], [["", "5", "6"], ["", "6", "7"], ["", "", "9"]])),
      params: { paired: true, gaussian: false, tails: "two-sided", effectSizes: true },
    }),
  );
  ok(bundle.webRCode.includes("wilcox.test(dat$x, dat$y, paired=TRUE"));
  strictEqual(bundle.csv, "\uFEFFx,y\n5,6\n6,7\n");
});

await check("one-sample Wilcoxon bundle: V/P/median per column, HL only when reported", () => {
  const data = table(["Title", "A"], [["", "12.1"], ["", "13.2"], ["", "11.4"]]);
  const withHL = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "one-sample-t",
        stats: [
          { label: "A — Test statistic (V)", value: 5 },
          { label: "A — P value", value: 0.04 },
          { label: "A — Median vs. hypothetical", value: 0.5 },
          { label: "A — Hodges-Lehmann pseudo-median vs. hypothetical", value: 0.45 },
        ],
      }),
      columns: columnsOf(data),
      params: { hypotheticalValue: 12, tails: "two-sided", gaussian: false, effectSizes: true },
    }),
  );
  deepStrictEqual(
    withHL.quantities.map((v) => v.key),
    ["g0_statistic", "g0_p_value", "g0_median_difference", "g0_hodges_lehmann"],
  );
  ok(withHL.webRCode.includes("wilcox.test(dat$value[dat$group == lvl[1]], mu=12"));
  const noHL = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "one-sample-t",
        stats: [
          { label: "A — Test statistic (V)", value: 5 },
          { label: "A — P value", value: 0.04 },
          { label: "A — Median vs. hypothetical", value: 0.5 },
        ],
      }),
      columns: columnsOf(data),
      params: { hypotheticalValue: 12, tails: "two-sided", gaussian: false, effectSizes: false },
    }),
  );
  deepStrictEqual(noHL.quantities.map((v) => v.key), ["g0_statistic", "g0_p_value", "g0_median_difference"]);
});

await check("Welch ANOVA bundle: oneway.test quantities; Welch t pins var.equal=FALSE", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "anova",
        subtitle: "Welch's ANOVA",
        stats: [
          { label: "F (Welch)", value: 7.5 },
          { label: "DFn", value: 2 },
          { label: "DFd", value: 9.3 },
          { label: "P value", value: 0.01 },
        ],
      }),
      columns: columnsOf(
        table(["Title", "G1", "G2", "G3"], [["", "1", "2", "5"], ["", "1.1", "3", "6"]]),
      ),
      params: { posthoc: "none", equalSd: false },
    }),
  );
  deepStrictEqual(
    bundle.quantities.map((v) => [v.key, v.label, v.expected]),
    [
      ["f_statistic", "F (Welch)", 7.5],
      ["df_numerator", "DFn", 2],
      ["df_denominator", "DFd", 9.3],
      ["p_value", "P value", 0.01],
    ],
  );
  ok(bundle.webRCode.includes("oneway.test(value ~ group, data=dat, var.equal=FALSE)"));
  ok(bundle.script.includes("Brown–Forsythe F and any post-hoc comparisons"));
  const welchT = mustBundle(
    prepareCheckInR({
      result: stubResult({
        stats: [
          { label: "t", value: -2.5 },
          { label: "df", value: 7.3 },
          { label: "P value", value: 0.037 },
          { label: "Mean difference", value: -3.5 },
        ],
      }),
      columns: columnsOf(tData),
      params: { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" },
    }),
  );
  ok(welchT.webRCode.includes("var.equal=FALSE"));
});

await check("correlation-matrix bundle: only reported pairs, pairwise-complete code", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "correlation-matrix",
        stats: [],
        matrix: {
          variables: ["A", "B", "C"],
          r: [
            [1, 0.5, null],
            [0.5, 1, 0.8],
            [null, 0.8, 1],
          ],
          p: [
            [null, 0.04, null],
            [0.04, null, 0.01],
            [null, 0.01, null],
          ],
        },
      }) as AnalysisResult,
      columns: columnsOf(table(["Title", "A", "B", "C"], [["", "1", "2", "3"], ["", "2", "4", "5"]])),
      params: { method: "pearson" },
    }),
  );
  deepStrictEqual(
    bundle.quantities.map((v) => v.key),
    ["r_0_1", "p_0_1", "r_1_2", "p_1_2"],
  );
  ok(bundle.webRCode.includes("complete.cases("));
  ok(bundle.webRCode.includes('method="pearson"'));
});

await check("weighted regression bundle + positivity refusal; Kendall label pin", () => {
  const xy = table(["Title", "X", "Y"], [["", "1", "2.3"], ["", "2", "4.1"], ["", "3", "5.9"], ["", "4", "8.2"]]);
  const lrStats = [
    { label: "Slope", value: 2 },
    { label: "Y-intercept", value: 0.5 },
    { label: "R squared", value: 0.9 },
    { label: "P value (slope ≠ 0)", value: 0.01 },
  ];
  const weighted = mustBundle(
    prepareCheckInR({
      result: stubResult({ testType: "linear-regression", stats: lrStats }),
      columns: columnsOf(xy),
      params: { forceOrigin: false, weights: "1/y2" },
    }),
  );
  ok(weighted.webRCode.includes("w <- (min(abs(dat$y))/dat$y)^2"));
  ok(weighted.webRCode.includes("weights=w"));
  ok(weighted.script.includes("weighted by 1/Y²"));
  const bad = prepareCheckInR({
    result: stubResult({ testType: "linear-regression", stats: lrStats }),
    columns: columnsOf(table(["Title", "X", "Y"], [["", "1", "-2"], ["", "2", "4"], ["", "3", "5"]])),
    params: { forceOrigin: false, weights: "1/y" },
  });
  ok("error" in bad && /weighted by 1\/y, which needs positive/.test(bad.error), JSON.stringify(bad));
  const kendall = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "correlation",
        stats: [{ label: "Kendall's tau", value: 0.8 }, { label: "P value", value: 0.02 }],
      }),
      columns: columnsOf(xy),
      params: { method: "kendall", mode: "two-datasets", datasets: ["X", "Y"] },
    }),
  );
  deepStrictEqual(
    kendall.quantities.map((v) => [v.key, v.label]),
    [
      ["r", "Kendall's tau"],
      ["p_value", "P value"],
    ],
  );
  ok(kendall.webRCode.includes('method="kendall"'));
});

await check("Baptista-Pike Fisher bundle checks the sample odds ratio, notes the interval", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "chi-square",
        stats: [
          { label: "P value (Fisher's exact test)", value: 0.03 },
          { label: "Odds ratio (Baptista–Pike)", value: 3.2 },
          { label: "Chi-square (for reference)", value: 5.1 },
          { label: "df", value: 1 },
        ],
      }),
      columns: columnsOf(table(["Title", "A", "B"], [["", "12", "8"], ["", "7", "13"]])),
      params: { test: "fisher", oddsRatio: "baptista-pike" },
    }),
  );
  const orQ = bundle.quantities.find((v) => v.key === "odds_ratio");
  strictEqual(orQ?.label, "Odds ratio (Baptista–Pike)");
  strictEqual(orQ?.expected, 3.2);
  ok(bundle.webRCode.includes("(m[1,1]*m[2,2])/(m[1,2]*m[2,1])"));
  ok(bundle.script.includes("Baptista–Pike odds-ratio interval"));
});

await check("slice-3 variants stay refused with a reason", () => {
  const survStats = [
    { label: "Chi-square", value: 4 },
    { label: "df", value: 1 },
    { label: "P value", value: 0.04 },
  ];
  const survCols = columnsOf(
    table(["Title", "Days", "Treated", "Placebo"], [["", "3", "1", ""], ["", "5", "", "1"]]),
  );
  for (const [curveTest, re] of [["gehan", /Gehan/], ["trend", /trend/]] as const) {
    const r = prepareCheckInR({
      result: stubResult({ testType: "survival", stats: survStats }),
      columns: survCols,
      params: { curveTest },
    });
    ok("error" in r && re.test(r.error), JSON.stringify(r));
  }
  const xy = table(["Title", "X", "Y1", "Y2"], [["", "1", "2", "3"], ["", "2", "4", "5"], ["", "3", "6", "7"]]);
  const lrStats = [{ label: "Slope", value: 1 }];
  const multiY = prepareCheckInR({
    result: stubResult({ testType: "linear-regression", stats: lrStats }),
    columns: columnsOf(xy),
    params: { forceOrigin: false, ys: ["Y1", "Y2"] },
  });
  ok("error" in multiY && /single Y data set/.test(multiY.error), JSON.stringify(multiY));
  const slopes = prepareCheckInR({
    result: stubResult({ testType: "linear-regression", stats: lrStats }),
    columns: columnsOf(xy),
    params: { forceOrigin: false, compareSlopes: true },
  });
  ok("error" in slopes && /slopes-and-intercepts/.test(slopes.error), JSON.stringify(slopes));
  const logn = prepareCheckInR({
    result: stubResult({}),
    columns: columnsOf(tData),
    params: { paired: false, gaussian: true, equalVariance: true, ratio: false, lognormal: true, tails: "two-sided" },
  });
  ok("error" in logn && /lognormal/.test(logn.error), JSON.stringify(logn));
  const xy1 = table(["Title", "X", "Y"], [["", "1", "2"], ["", "2", "4"], ["", "3", "6"]]);
  const fp = prepareCheckInR({
    result: stubResult({ testType: "linear-regression", stats: lrStats }),
    columns: columnsOf(xy1),
    params: { forceOrigin: false, fixedPoint: { x: 1, y: 2 } },
  });
  ok("error" in fp && /fixed point/.test(fp.error), JSON.stringify(fp));
  const rm = prepareCheckInR({
    result: stubResult({ testType: "linear-regression", stats: lrStats }),
    columns: columnsOf(xy1),
    params: { forceOrigin: false, replicates: "means" },
  });
  ok("error" in rm && /replicates-averaged/.test(rm.error), JSON.stringify(rm));
});

await check("verdicts: MWU bundle PASS on exact values, FAIL when perturbed (fake evaluator)", async () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({ subtitle: "Mann-Whitney test", stats: npStats }),
      columns: columnsOf(tData),
      params: { paired: false, gaussian: false, tails: "two-sided", effectSizes: true },
    }),
  );
  const exact = Object.fromEntries(bundle.quantities.map((v) => [v.key, v.expected]));
  strictEqual((await runCheckInR(bundle, async () => exact)).overall, "PASS");
  const perturbed = {
    ...bundle,
    quantities: bundle.quantities.map((v) => (v.key === "p_value" ? { ...v, expected: (v.expected ?? 0) + 0.01 } : v)),
  };
  const bad = await runCheckInR(perturbed, async () => exact);
  strictEqual(bad.overall, "FAIL");
  strictEqual(bad.rows.find((r) => r.key === "p_value")?.verdict, "FAIL");
});

// ── Real webR leg: runAnalysis → bundle → runCheckInR PASS, perturbed FAIL ──

const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
const MIME: Record<string, string> = { ".json": "application/json", ".tgz": "application/gzip", ".rds": "application/octet-stream" };
const server = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
  const file = resolve(REPO_DIR, path);
  if (!path || !file.startsWith(`${resolve(REPO_DIR)}${sep}`) || !existsSync(file) || !statSync(file).isFile()) {
    res.writeHead(404);
    res.end();
    return;
  }
  res.writeHead(200, { "Content-Type": MIME[path.slice(path.lastIndexOf("."))] ?? "text/plain" });
  res.end(readFileSync(file));
});
await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
setPackageRepo(`http://127.0.0.1:${(server.address() as { port: number }).port}`, { allowCdnFallback: false });
const webR = await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

async function realCheck2(name: string, data: TableData, type: Parameters<typeof runAnalysis>[0], params: unknown) {
  await check(name, async () => {
    const outcome = await runAnalysis(type, data, params as AnalysisParams);
    if ("error" in outcome) throw new Error(`runAnalysis: ${outcome.error}`);
    const bundle = mustBundle(
      prepareCheckInR({ result: outcome, columns: columnsOf(data, params as { sets?: string[] }), params }),
    );
    const report = await runCheckInR(bundle);
    const fails = report.rows.filter((r) => r.verdict === "FAIL");
    if (report.overall !== "PASS" || fails.length)
      throw new Error(`verdicts: ${fails.map((r) => `${r.key} titer=${r.expected} r=${r.actual}`).join("; ") || "none checked"}`);
    // Perturbed negative test against the real R values: one expected value
    // shifted by +0.05 must FAIL that row and the overall verdict.
    const actuals = Object.fromEntries(report.rows.map((r) => [r.key, r.actual]));
    const target =
      bundle.quantities.find((v) => v.key === "p_value" || v.key.endsWith("_p_value") || v.key.startsWith("p_")) ??
      bundle.quantities[0];
    if (!target) throw new Error("bundle has no quantities");
    const perturbed = {
      ...bundle,
      quantities: bundle.quantities.map((v) => (v.key === target.key ? { ...v, expected: (v.expected ?? 0) + 0.05 } : v)),
    };
    const bad = compareCheckInR(perturbed, actuals);
    if (bad.overall !== "FAIL" || bad.rows.find((r) => r.key === target.key)?.verdict !== "FAIL")
      throw new Error("perturbed expected did not FAIL");
    console.log(
      `  ${name}: ${report.rows.filter((r) => r.verdict === "PASS").length} PASS, ${report.rows.filter((r) => r.verdict === "NOT CHECKED").length} NOT CHECKED, perturbed FAIL ok`,
    );
    if (name.startsWith("Mann-Whitney"))
      console.log(`RECORDED MWU quantities=${JSON.stringify(bundle.quantities)} r=${JSON.stringify(report.rows.map((r) => [r.key, r.actual]))}`);
  });
}

await realCheck2(
  "Mann-Whitney (unpaired, tied values) recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "2.1", "5.5"],
      ["", "3.0", "6.1"],
      ["", "3.4", "4.2"],
      ["", "4.2", "7.0"],
      ["", "5.1", "8.2"],
      ["", "3.0", "6.5"],
    ],
  ),
  "compare-two-groups",
  { paired: false, gaussian: false, tails: "two-sided", effectSizes: true },
);

await realCheck2(
  "Wilcoxon matched-pairs recomputes PASS in real webR",
  table(
    ["Title", "Before", "After"],
    [
      ["", "5.1", "6.0"],
      ["", "6.3", "6.8"],
      ["", "5.9", "5.9"],
      ["", "6.8", "7.4"],
      ["", "6.1", "6.9"],
      ["", "7.0", "7.9"],
    ],
  ),
  "compare-two-groups",
  { paired: true, gaussian: false, tails: "two-sided", effectSizes: true },
);

await realCheck2(
  "one-sample Wilcoxon recomputes PASS in real webR",
  table(
    ["Title", "A"],
    [
      ["", "12.1"],
      ["", "11.4"],
      ["", "13.2"],
      ["", "12.8"],
      ["", "10.9"],
      ["", "12.4"],
    ],
  ),
  "one-sample-t",
  { hypotheticalValue: 12, tails: "two-sided", gaussian: false, effectSizes: true },
);

await realCheck2(
  "Welch t (unequal variances) recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "12.1", "14.3"],
      ["", "11.4", "18.9"],
      ["", "13.2", "13.1"],
      ["", "12.8", "20.4"],
      ["", "10.9", "15.2"],
    ],
  ),
  "compare-two-groups",
  { paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided", effectSizes: true },
);

await realCheck2(
  "Welch ANOVA recomputes PASS in real webR",
  table(
    ["Title", "G1", "G2", "G3"],
    [
      ["", "1.1", "0.4", "5.1"],
      ["", "1.4", "3.8", "5.6"],
      ["", "1.2", "6.2", "5.3"],
      ["", "1.6", "2.9", "5.9"],
      ["", "1.3", "8.1", "5.5"],
    ],
  ),
  "anova",
  { posthoc: "none", equalSd: false, effectSizes: true },
);

await realCheck2(
  "correlation matrix (XY mode, Pearson) recomputes PASS in real webR",
  table(
    ["Title", "X", "Y1", "Y2", "Y3"],
    [
      ["", "0", "1", "2.1", "9"],
      ["", "0", "2", "3.9", "7"],
      ["", "0", "3", "6.2", "8"],
      ["", "0", "4", "7.8", "5"],
      ["", "0", "5", "10.2", "6"],
      ["", "0", "6", "11.9", "3"],
    ],
  ),
  "correlation",
  { method: "pearson", mode: "matrix", effectSizes: true },
);

await realCheck2(
  "correlation-matrix (Multiple Variables, Spearman) recomputes PASS in real webR",
  table(
    ["Title", "A", "B", "C"],
    [
      ["", "1", "2.1", "9"],
      ["", "2", "3.9", "7"],
      ["", "3", "", "8"],
      ["", "4", "7.8", "5"],
      ["", "5", "10.2", "6"],
      ["", "6", "11.9", "3"],
    ],
  ),
  "correlation-matrix",
  { method: "spearman", effectSizes: true },
);

await realCheck2(
  "correlation (two-datasets, Kendall) recomputes PASS in real webR",
  table(
    ["Title", "X", "Y"],
    [
      ["", "1", "2"],
      ["", "2", "4.1"],
      ["", "3", "5.9"],
      ["", "4", "5.5"],
      ["", "5", "9.8"],
      ["", "6", "12.3"],
    ],
  ),
  "correlation",
  { method: "kendall", mode: "two-datasets", datasets: ["X", "Y"], effectSizes: true },
);

await realCheck2(
  "weighted linear regression (1/Y²) recomputes PASS in real webR",
  table(
    ["Title", "X", "Y"],
    [
      ["", "1", "2.3"],
      ["", "2", "4.1"],
      ["", "3", "5.9"],
      ["", "4", "8.2"],
      ["", "5", "9.7"],
      ["", "6", "12.1"],
    ],
  ),
  "linear-regression",
  { forceOrigin: false, weights: "1/y2" },
);

await realCheck2(
  "contingency Fisher + Baptista-Pike recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "12", "8"],
      ["", "7", "13"],
    ],
  ),
  "chi-square",
  { test: "fisher", oddsRatio: "baptista-pike" },
);

await check("the exported Mann-Whitney script itself runs in R (webR FS + read.csv + comparison)", async () => {
  const data = table(
    ["Title", "A", "B"],
    [
      ["", "2.1", "5.5"],
      ["", "3.0", "6.1"],
      ["", "3.4", "4.2"],
      ["", "4.2", "7.0"],
      ["", "5.1", "8.2"],
      ["", "3.0", "6.5"],
    ],
  );
  const params = { paired: false, gaussian: false, tails: "two-sided", effectSizes: true };
  const outcome = await runAnalysis("compare-two-groups", data, params as AnalysisParams);
  if ("error" in outcome) throw new Error(outcome.error);
  const bundle = mustBundle(prepareCheckInR({ result: outcome, columns: columnsOf(data), params }));
  (webR.FS as unknown as { writeFile: (p: string, d: Uint8Array) => void }).writeFile(
    bundle.csvName,
    new TextEncoder().encode(bundle.csv),
  );
  await webR.evalR(bundle.script);
  const verdicts = await (await webR.evalR("comparison$verdict") as unknown as { toArray: () => Promise<unknown[]> }).toArray();
  deepStrictEqual(verdicts, bundle.quantities.map(() => "PASS"));
});

server.close();
console.log(`\nplane28/checkin-r: ${pass} passed, ${failed.length} failed${failed.length ? ` (${failed.join("; ")})` : ""}`);
process.exit(failed.length ? 1 : 0);
