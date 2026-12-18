/// <reference types="node" />
// Check-in-R (seq 941, lane plane27/A) pins. FAIL on base 03b88318 (2.7.5):
// src/lib/checkin-r.ts does not exist there. PASS on head.
//
// Pure pins: the per-quantity tolerance table is exact; generation is
// deterministic (same inputs → byte-identical script and CSV once the
// `# Created:` line is normalized); the script carries the data load, the
// comparison data frame and sessionInfo; verdicts PASS on matching values
// and FAIL on a perturbed expected value (the negative test), with a fake
// evaluator through the real `runCheckInR`.
// Real-webR leg: each slice-1 family actually runs in webR (`runAnalysis`
// produces Titer's numbers, `prepareCheckInR` builds the pair, `runCheckInR`
// recomputes through the engine) and must verdict PASS overall — the same
// recomputation the exported script performs. Standalone:
// `node --import tsx tests/plane27/checkin-r.ts` (npm run test:plane27).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHECKIN_R_TOLERANCES,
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
    subtitle: "Student's t test",
    stats: [
      { label: "t", value: -2.5 },
      { label: "df", value: 8 },
      { label: "P value", value: 0.037, p: true },
      { label: "Mean difference", value: -3.5 },
    ],
    groups: [],
    notes: "",
    ...over,
  }) as AnalysisResult;

// ── Pure pins ────────────────────────────────────────────────────────────────

await check("tolerance table is exact", () => {
  deepStrictEqual(CHECKIN_R_TOLERANCES, {
    statistic: { abs: 1e-9, rel: 1e-6 },
    pvalue: { abs: 1e-9, rel: 1e-6 },
    df: { abs: 1e-9, rel: 1e-9 },
    estimate: { abs: 1e-8, rel: 1e-6 },
  });
});

const tData = table(
  ["Title", "A", "B"],
  [
    ["", "1", "5"],
    ["", "2", "6"],
    ["", "3", "7"],
  ],
);
const tParams = { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" };

await check("t-test bundle: CSV, script shape and quantities are pinned", () => {
  const bundle = mustBundle(
    prepareCheckInR({ result: stubResult({}), columns: columnsOf(tData), params: tParams, createdAt: "2026-01-01T00:00:00.000Z" }),
  );
  strictEqual(bundle.csvName, "student-s-t-test-checkin-r-data.csv");
  strictEqual(bundle.scriptName, "student-s-t-test-checkin-r.R");
  strictEqual(bundle.csv, "\uFEFFvalue,group\n1,A\n2,A\n3,A\n5,B\n6,B\n7,B\n");
  deepStrictEqual(
    bundle.quantities.map((v) => [v.key, v.label, v.kind, v.expected]),
    [
      ["t_statistic", "t", "statistic", -2.5],
      ["df", "df", "df", 8],
      ["p_value", "P value", "pvalue", 0.037],
      ["mean_difference", "Mean difference", "estimate", -3.5],
    ],
  );
  ok(bundle.script.includes('dat <- read.csv("student-s-t-test-checkin-r-data.csv", stringsAsFactors=FALSE, fileEncoding="UTF-8-BOM", na.strings=character(), colClasses=c(group="character"))'));
  ok(bundle.script.includes("comparison$verdict"));
  ok(bundle.script.includes("sessionInfo()"));
  ok(bundle.script.includes("variance-rexport"));
  ok(bundle.webRCode.includes("t.test("));
  deepStrictEqual(bundle.requiredPackages, []);
});

await check("generation is deterministic (Created line normalized)", () => {
  const a = mustBundle(prepareCheckInR({ result: stubResult({}), columns: columnsOf(tData), params: tParams, createdAt: "2026-01-01T00:00:00.000Z" }));
  const b = mustBundle(prepareCheckInR({ result: stubResult({}), columns: columnsOf(tData), params: tParams, createdAt: "2027-06-06T06:06:06.000Z" }));
  const norm = (s: string) => s.replace(/^# Created: .*$/m, "# Created: <normalized>");
  strictEqual(norm(a.script), norm(b.script));
  strictEqual(a.csv, b.csv);
  strictEqual(a.webRCode, b.webRCode);
});

await check("verdicts: matching values PASS, perturbed expected FAILs, blanks NOT CHECKED", async () => {
  const bundle = mustBundle(prepareCheckInR({ result: stubResult({}), columns: columnsOf(tData), params: tParams }));
  const exact = Object.fromEntries(bundle.quantities.map((v) => [v.key, v.expected]));
  const good = compareCheckInR(bundle, exact);
  strictEqual(good.overall, "PASS");
  ok(good.rows.every((r) => r.verdict === "PASS"));
  // Perturbed-value negative test: Titer's P perturbed by +0.01 must FAIL.
  const perturbed = { ...bundle, quantities: bundle.quantities.map((v) => (v.key === "p_value" ? { ...v, expected: (v.expected ?? 0) + 0.01 } : v)) };
  const bad = compareCheckInR(perturbed, exact);
  strictEqual(bad.overall, "FAIL");
  strictEqual(bad.rows.find((r) => r.key === "p_value")?.verdict, "FAIL");
  // Through the real executor with a fake evaluator (mocked bridge shape).
  const viaFake = await runCheckInR(bundle, async () => exact);
  strictEqual(viaFake.overall, "PASS");
  const viaFakeBad = await runCheckInR(perturbed, async () => exact);
  strictEqual(viaFakeBad.overall, "FAIL");
  // A blank (null) expected value is NOT CHECKED, never a silent PASS.
  const withBlank = stubResult({
    stats: [
      { label: "t", value: -2.5 },
      { label: "df", value: 8 },
      { label: "P value", value: null, p: true },
      { label: "Mean difference", value: -3.5 },
    ],
  });
  const blankBundle = mustBundle(prepareCheckInR({ result: withBlank, columns: columnsOf(tData), params: tParams }));
  const blankReport = compareCheckInR(blankBundle, exact);
  strictEqual(blankReport.rows.find((r) => r.key === "p_value")?.verdict, "NOT CHECKED");
  strictEqual(blankReport.overall, "PASS");
});

await check("unsupported variants are refused with a reason, never silently checked", () => {
  // Slice 2 (plane28/D) lifted the Mann–Whitney/Welch refusals: both now build
  // a bundle (real-webR pins live in tests/plane28/checkin-r.ts).
  const nonParametric = prepareCheckInR({
    result: stubResult({ subtitle: "Mann-Whitney test" }),
    columns: columnsOf(tData),
    params: { ...tParams, gaussian: false },
  });
  ok(!("error" in nonParametric) && nonParametric.webRCode.includes("wilcox.test("), JSON.stringify(nonParametric));
  const wrongFamily = prepareCheckInR({
    result: stubResult({ testType: "descriptive-statistics" }),
    columns: columnsOf(tData),
    params: tParams,
  });
  ok("error" in wrongFamily && /slices 1-2/.test(wrongFamily.error), JSON.stringify(wrongFamily));
  const welchAnova = prepareCheckInR({
    result: stubResult({
      testType: "anova",
      subtitle: "Welch's ANOVA",
      stats: [{ label: "F (Welch)", value: 3 }],
    }),
    columns: columnsOf(tData),
    params: { posthoc: "none", equalSd: false },
  });
  ok(!("error" in welchAnova) && welchAnova.webRCode.includes("oneway.test("), JSON.stringify(welchAnova));
  // Two columns sharing a title would merge into one group in the long CSV.
  const dupData = table(
    ["Title", "A", "A"],
    [
      ["", "1", "5"],
      ["", "2", "6"],
      ["", "3", "7"],
    ],
  );
  const dup = prepareCheckInR({ result: stubResult({}), columns: columnsOf(dupData), params: tParams });
  ok("error" in dup && /both titled/.test(dup.error), JSON.stringify(dup));
});

// ── Real webR leg: runAnalysis → bundle → runCheckInR must verdict PASS ────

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

async function realCheck(name: string, data: TableData, type: Parameters<typeof runAnalysis>[0], params: unknown) {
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
    console.log(`  ${name}: ${report.rows.filter((r) => r.verdict === "PASS").length} PASS, ${report.rows.filter((r) => r.verdict === "NOT CHECKED").length} NOT CHECKED`);
    // Recorded values for the UI fixture (derived from this actual run).
    if (name.startsWith("t-test (Student)"))
      console.log(`RECORDED t-test quantities=${JSON.stringify(bundle.quantities)} r=${JSON.stringify(report.rows.map((r) => [r.key, r.actual]))}`);
  });
}

await realCheck(
  "t-test (Student, unpaired) recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "12.1", "14.3"],
      ["", "11.4", "15.1"],
      ["", "13.2", "13.8"],
      ["", "12.8", "16.2"],
      ["", "10.9", "14.9"],
    ],
  ),
  "compare-two-groups",
  { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", effectSizes: true },
);

await realCheck(
  "t-test (paired) recomputes PASS in real webR",
  table(
    ["Title", "Before", "After"],
    [
      ["", "5.1", "6.0"],
      ["", "6.3", "6.8"],
      ["", "5.9", "7.1"],
      ["", "6.8", "7.4"],
      ["", "6.1", "6.9"],
    ],
  ),
  "compare-two-groups",
  { paired: true, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", effectSizes: true },
);

await realCheck(
  "one-sample t recomputes PASS in real webR",
  table(
    ["Title", "A"],
    [
      ["", "12.1"],
      ["", "11.4"],
      ["", "13.2"],
      ["", "12.8"],
      ["", "10.9"],
    ],
  ),
  "one-sample-t",
  { hypotheticalValue: 12, tails: "two-sided", gaussian: true, effectSizes: true },
);

await realCheck(
  "one-way ANOVA (ordinary) recomputes PASS in real webR",
  table(
    ["Title", "G1", "G2", "G3"],
    [
      ["", "1.1", "3.2", "5.1"],
      ["", "1.4", "3.8", "5.6"],
      ["", "1.2", "3.5", "5.3"],
      ["", "1.6", "4.1", "5.9"],
      ["", "1.3", "3.9", "5.5"],
    ],
  ),
  "anova",
  { posthoc: "none", effectSizes: true },
);

await realCheck(
  "correlation (two-datasets, Pearson) recomputes PASS in real webR",
  table(
    ["Title", "X", "Y"],
    [
      ["", "1", "2"],
      ["", "2", "4.1"],
      ["", "3", "5.9"],
      ["", "4", "8.2"],
      ["", "5", "9.8"],
      ["", "6", "12.3"],
    ],
  ),
  "correlation",
  { method: "pearson", mode: "two-datasets", datasets: ["X", "Y"], effectSizes: true },
);

await realCheck(
  "correlation (X vs every Y, Spearman) recomputes PASS in real webR",
  table(
    ["Title", "X", "Y1", "Y2"],
    [
      ["", "1", "2.1", "9"],
      ["", "2", "3.9", "7"],
      ["", "3", "6.2", "8"],
      ["", "4", "7.8", "5"],
      ["", "5", "10.2", "6"],
      ["", "6", "11.9", "3"],
    ],
  ),
  "correlation",
  { method: "spearman", mode: "x-vs-every-y", effectSizes: true },
);

await realCheck(
  "linear regression recomputes PASS in real webR",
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
  { forceOrigin: false },
);

await realCheck(
  "survival log-rank recomputes PASS in real webR",
  table(
    ["Title", "Days", "Treated", "Placebo"],
    [
      ["", "3", "1", ""],
      ["", "5", "", "1"],
      ["", "7", "0", "1"],
      ["", "8", "", "1"],
      ["", "10", "1", ""],
      ["", "12", "", "0"],
      ["", "15", "1", "1"],
      ["", "20", "0", ""],
    ],
  ),
  "survival",
  { curveTest: "logrank", correction: "holm" },
);

await realCheck(
  "contingency Fisher 2x2 recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "12", "8"],
      ["", "7", "13"],
    ],
  ),
  "chi-square",
  { test: "fisher" },
);

await realCheck(
  "contingency Pearson 3x2 recomputes PASS in real webR",
  table(
    ["Title", "A", "B"],
    [
      ["", "12", "8"],
      ["", "7", "11"],
      ["", "9", "10"],
    ],
  ),
  "chi-square",
  { test: "chi-square" },
);

await check("the exported script itself runs in R (webR FS + read.csv + comparison)", async () => {
  const data = table(
    ["Title", "A", "B"],
    [
      ["", "12.1", "14.3"],
      ["", "11.4", "15.1"],
      ["", "13.2", "13.8"],
      ["", "12.8", "16.2"],
      ["", "10.9", "14.9"],
    ],
  );
  const params = { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided", effectSizes: true };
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
console.log(`\nplane27/checkin-r: ${pass} passed, ${failed.length} failed${failed.length ? ` (${failed.join("; ")})` : ""}`);
process.exit(failed.length ? 1 : 0);
