/// <reference types="node" />
// Sweep-139 lane pins (checkin-r): exported-script CSV group labels that
// read.csv would mangle ("NA", "01" vs "1"), R reserved-word /
// underscore-start matrix column titles, Welch ANOVA centering/scaling,
// Pearson matrix magnitude scaling (rank methods stay raw), weighted-line
// normalized weights + scaled lm, and the Kendall x-vs-Y label.
// Standalone: `node --import tsx tests/sweep139/checkin-r.ts`
// Pins unrun in the sweep lane; full gate owed at drain.
import { ok, strictEqual } from "node:assert/strict";
import { prepareCheckInR, type CheckInRBundle } from "../../src/lib/checkin-r";
import { readTable } from "../../src/lib/dataset";
import type { AnalysisResult } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}
const table = (columns: string[], rows: (string | null)[][]): TableData =>
  ({ columns, rows }) as unknown as TableData;
const columnsOf = (data: TableData) => readTable(data).columns;
const mustBundle = (b: ReturnType<typeof prepareCheckInR>): CheckInRBundle => {
  if ("error" in b) throw new Error(b.error);
  return b;
};
const stubResult = (over: Partial<AnalysisResult>): AnalysisResult =>
  ({ testType: "compare-two-groups", subtitle: "stub", stats: [], groups: [], notes: "", ...over }) as AnalysisResult;
const npStats = [
  { label: "Test statistic", value: 1 },
  { label: "P value", value: 0.5 },
  { label: "Hodges-Lehmann difference", value: 0 },
  { label: "Median difference", value: 0 },
];

await pin("Mann-Whitney groups titled NA / 01 stay character in the exported script", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({ stats: npStats }),
      columns: columnsOf(table(["Title", "NA", "01"], [["", "1", "5"], ["", "2", "6"], ["", "3", "7"]])),
      params: { paired: false, gaussian: false, tails: "two-sided" },
    }),
  );
  ok(bundle.script.includes('na.strings=character(), colClasses=c(group="character")'), bundle.script);
  ok(bundle.csv.includes(",NA\n") && bundle.csv.includes(",01\n"), bundle.csv);
  // CONTROL: the webR twin already carried them as distinct strings.
  ok(bundle.webRCode.includes('group=c("NA","NA","NA","01","01","01")'), bundle.webRCode);
});

await pin("correlation-matrix titles that are R reserved words / underscore-start are prefixed", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "correlation-matrix",
        matrix: {
          variables: ["function", "_dose", "in"],
          r: [
            [1, 0.5, 0.2],
            [0.5, 1, 0.8],
            [0.2, 0.8, 1],
          ],
          p: [
            [null, 0.04, 0.5],
            [0.04, null, 0.01],
            [0.5, 0.01, null],
          ],
        },
      }) as AnalysisResult,
      columns: columnsOf(
        table(["Title", "function", "_dose", "in"], [["", "1", "2", ""], ["", "2", "4", "5"], ["", "3", "5", "6"]]),
      ),
      params: { method: "pearson" },
    }),
  );
  strictEqual(bundle.csv.split("\n")[0], "\uFEFFx_function,x__dose,x_in");
  ok(bundle.webRCode.includes("data.frame(x_function="), bundle.webRCode);
  ok(bundle.webRCode.includes('dat[["x_function"]]'), bundle.webRCode);
  ok(!bundle.webRCode.includes("data.frame(function="), bundle.webRCode);
  // Missing matrix cells are empty CSV fields (read.csv -> NA even with
  // na.strings=character()), never the literal NA a group label may be.
  ok(bundle.csv.includes("1,2,\n"), bundle.csv);
  ok(!bundle.csv.includes(",NA"), bundle.csv);
});

await pin("Welch ANOVA centers/scales before oneway.test, as the runner does", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "anova",
        stats: [
          { label: "F (Welch)", value: 7.5 },
          { label: "DFn", value: 2 },
          { label: "DFd", value: 9.3 },
          { label: "P value", value: 0.01 },
        ],
      }),
      columns: columnsOf(table(["Title", "G1", "G2", "G3"], [["", "1", "2", "5"], ["", "1.1", "3", "6"]])),
      params: { posthoc: "none", equalSd: false },
    }),
  );
  const center = bundle.webRCode.indexOf("gm <- mean(dat$value)");
  const test = bundle.webRCode.indexOf("oneway.test(value ~ group");
  ok(center >= 0 && test > center, bundle.webRCode);
  ok(bundle.webRCode.includes("dat$value <- (dat$value - gm) / sc"), bundle.webRCode);
});

await pin("Pearson matrix pairs are magnitude-scaled; Spearman pairs stay raw", () => {
  const mk = (method: string) =>
    mustBundle(
      prepareCheckInR({
        result: stubResult({
          testType: "correlation-matrix",
          matrix: { variables: ["A", "B"], r: [[1, 0.5], [0.5, 1]], p: [[null, 0.04], [0.04, null]] },
        }) as AnalysisResult,
        columns: columnsOf(table(["Title", "A", "B"], [["", "1", "2"], ["", "2", "4"], ["", "3", "5"]])),
        params: { method },
      }),
    );
  // Divisor floored at .Machine$double.xmin (sweep140): a constant-zero
  // column stays 0 instead of 0/0 = NaN killing the whole script.
  const pearson = mk("pearson");
  ok(pearson.webRCode.includes("a_0_1 / max(abs(a_0_1), .Machine$double.xmin)"), pearson.webRCode);
  ok(pearson.webRCode.includes("b_0_1 / max(abs(b_0_1), .Machine$double.xmin)"), pearson.webRCode);
  const spearman = mk("spearman");
  ok(spearman.webRCode.includes('cor.test(dat[["A"]][ok_0_1], dat[["B"]][ok_0_1], method="spearman")'), spearman.webRCode);
  ok(!spearman.webRCode.includes("max(abs("), spearman.webRCode);
});

await pin("weighted line builds normalized ratio weights and fits scaled x/y", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "linear-regression",
        stats: [
          { label: "Slope", value: 2 },
          { label: "Y-intercept", value: 0.5 },
          { label: "R squared", value: 0.9 },
          { label: "P value (slope ≠ 0)", value: 0.01 },
        ],
      }),
      columns: columnsOf(table(["Title", "X", "Y"], [["", "1", "2.3"], ["", "2", "4.1"], ["", "3", "5.9"], ["", "4", "8.2"]])),
      params: { forceOrigin: false, weights: "1/y2" },
    }),
  );
  ok(bundle.webRCode.includes("w <- (min(abs(dat$y))/dat$y)^2"), bundle.webRCode);
  ok(!bundle.webRCode.includes("w <- 1/dat$y^2"), bundle.webRCode);
  ok(bundle.webRCode.includes("data=data.frame(x=dat$x/sx, y=dat$y/sy), weights=w"), bundle.webRCode);
  ok(bundle.webRCode.includes("slope=unname(cf[length(cf)]) * sy / sx"), bundle.webRCode);
  ok(bundle.webRCode.includes("intercept=unname(cf[1]) * sy"), bundle.webRCode);
});

await pin("Kendall x-vs-every-Y quantities are labelled tau, not r", () => {
  const bundle = mustBundle(
    prepareCheckInR({
      result: stubResult({
        testType: "correlation",
        correlations: [{ variable: "Y1", r: 0.8, p: 0.02, low: null, high: null }],
      }) as AnalysisResult,
      columns: columnsOf(table(["Title", "X", "Y1"], [["", "1", "2"], ["", "2", "4"], ["", "3", "6"]])),
      params: { method: "kendall", mode: "x-vs-every-y" },
    }),
  );
  strictEqual(bundle.quantities[0]?.label, "Y1 — tau");
  ok(bundle.webRCode.includes('method="kendall"'), bundle.webRCode);
});

console.log(`\nsweep139/checkin-r: ${passed} passed`);
