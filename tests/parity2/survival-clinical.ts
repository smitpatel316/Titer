/// <reference types="node" />
// Parity2 lane L4 (survival + clinical) pin tests — standalone, per-lane file.
// Run: `node --import tsx tests/parity2/survival-clinical.ts`
//
// Gaps closed on this lane (FAIL on the base commit, PASS on the head):
//  1. Bland-Altman completeness: the proportional-bias regression (difference
//     on mean, Bland & Altman 1995) and the ratio/percent analysis for
//     all-positive pairs (Bland & Altman 1999) in src/stats/column/bland-altman.ts.
//  2. Cox proportional-hazards (Multiple Variables) proportional-hazards
//     assumption test — scaled Schoenfeld residuals via survival::cox.zph,
//     global and per covariate, in src/stats/survival/cox-ph.ts. The base
//     runner explicitly did not test the assumption.
//  3. ROC graph positive class: GraphOptions.rocPositive (Data section +
//     MCP) honoured by the ROC graph builder, instead of always taking the
//     largest truth value.
//
// Already-done regression pins (PASS on base and head, labelled below):
// basic Bland-Altman bias/limits, ROC AUC/DeLong/Youden, the Kaplan-Meier
// steps, Deming's jackknife notes, the all-censored survival/Cox loud errors.
//
// Reference values are independent oracles, computed before the pins were
// written: R (webR, bundled survival package) `lm(diff ~ mean)`, `pt`/`qt`,
// `coxph` + `cox.zph`, and a placement-value DeLong computation — cross-checked
// against an independent Python implementation of the same formulas (which
// agreed to every printed digit). Tolerances are 1e-9 relative unless a pin
// says otherwise. The webR setup mirrors tests/reference.ts (the bundled
// webr-repo/ served on localhost); without it this file fails loudly, never
// silently skips.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readTable } from "../../src/lib/dataset";
import type { TableData } from "../../src/store/types";
import * as BA from "../../src/stats/column/bland-altman";
import { computeRocCurve, type RocPair } from "../../src/stats/column/roc-curve";
import { kaplanMeier } from "../../src/lib/kaplan-meier";
import { runCoxPH } from "../../src/stats/survival/cox-ph";
import { survivalGroups } from "../../src/stats/survival/base";
import { demingRegressionSpec } from "../../src/stats/xy/deming-regression";
import { GRAPHS, newGraphOptions, plotColumns } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { ensurePackages, setPackageRepo, startR } from "../../src/stats/webr";
import { parseProjectFile, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import type { ProjectNode } from "../../src/store/types";

let failures = 0;
const check = (label: string, cond: boolean, detail = "") => {
  if (cond) console.log(`PASS ${label}`);
  else {
    failures++;
    console.log(`FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
};
/** 1e-9 relative (with a unit floor so a legitimately tiny P value is not
 *  failed on float dust below 1e-12 absolute). */
const closeRel = (actual: number | null | undefined, expected: number) =>
  actual != null && Number.isFinite(actual) && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected));

// ── webR setup (mirrors tests/reference.ts) ────────────────────────────────
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
if (!existsSync(`${REPO_DIR}MANIFEST.json`)) {
  console.error("FAIL webr-repo/ is not built — run scripts/build-webr-repo.sh (or symlink the main checkout's webr-repo) and re-run.");
  process.exit(1);
}
const repoServer = createServer((req, res) => {
  const path = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\/+/, "");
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
setPackageRepo(`http://127.0.0.1:${(repoServer.address() as { port: number }).port}`, { allowCdnFallback: false });
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
await ensurePackages(["survival"]);

// ── Fixtures ───────────────────────────────────────────────────────────────
const table = (columns: string[], rows: string[][]): TableData => ({
  columns,
  rows: rows.map((row) => row.map((cell) => (cell === "" ? null : cell))),
});

// Bland-Altman fixture A (no proportional bias expected): slope ≈ −0.017.
const baA = [12.1, 11.4, 13.2, 12.8, 10.9, 12.5, 11.8, 13.0, 12.2, 11.6];
const baB = [12.4, 11.9, 13.0, 13.5, 11.2, 12.9, 12.0, 13.6, 12.1, 12.5];
// Fixture B (strong proportional bias: the second method reads ~10% low):
// slope ≈ 0.113, P ≈ 1.5e-5.
const baA2 = [10, 20, 30, 40, 50, 60, 70, 80];
const baB2 = [9.4, 17.6, 27.9, 35.8, 45.6, 53.7, 63.2, 71.5];
const diffsOf = (a: number[], b: number[]) => a.map((v, i) => v - b[i]);
const meansOf = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) / 2);

// The plan-10 Cox fixture from tests/reference.ts (n = 16, 12 events).
const coxTable = table(
  ["Title", "Time", "Status", "Trt", "Age"],
  [
    ["", "3", "1", "0", "62"], ["", "5", "1", "0", "58"], ["", "7", "0", "0", "65"], ["", "8", "1", "0", "70"],
    ["", "10", "1", "0", "55"], ["", "12", "0", "0", "68"], ["", "15", "1", "0", "61"], ["", "20", "1", "0", "59"],
    ["", "6", "1", "1", "60"], ["", "9", "1", "1", "57"], ["", "12", "1", "1", "63"], ["", "15", "0", "1", "66"],
    ["", "18", "1", "1", "54"], ["", "22", "1", "1", "71"], ["", "25", "0", "1", "64"], ["", "30", "1", "1", "56"],
  ],
);
const coxAllCensored = table(
  ["Title", "Time", "Status", "Trt", "Age"],
  coxTable.rows.map((r) => [String(r[0] ?? ""), String(r[1]), "0", String(r[3]), String(r[4])]),
);

// ── Already done (regression pins, pass on base and head) ──────────────────
{
  const s = BA.computeBlandAltman(diffsOf(baA, baB));
  check("[regression] BA basic bias", closeRel(s.bias, -0.36), String(s.bias));
  check("[regression] BA basic SD", closeRel(s.sd, 0.3405877273185278), String(s.sd));
  check("[regression] BA basic lower limit", closeRel(s.lower, -1.0275519455443145), String(s.lower));
  check("[regression] BA basic upper limit", closeRel(s.upper, 0.30755194554431453), String(s.upper));
}
{
  const pairs: RocPair[] = [
    ...[0.9, 0.8, 0.7, 0.4].map((score) => ({ label: "1", score })),
    ...[0.6, 0.3, 0.2, 0.1].map((score) => ({ label: "0", score })),
  ];
  const r = computeRocCurve(pairs, "1");
  check("[regression] ROC AUC = 15/16", closeRel(r.auc, 0.9375), String(r.auc));
  check("[regression] ROC DeLong SE", closeRel(r.se, 0.08838834764831845), String(r.se));
  check("[regression] ROC CI upper truncated to 1", r.ciHigh === 1 && r.truncated, `${r.ciHigh} ${r.truncated}`);
  // Youden tie (0.7 and 0.4 both give J = 0.75): the highest threshold wins.
  check("[regression] ROC Youden optimum threshold 0.7 (tie rule)", r.optimum.threshold === 0.7, String(r.optimum.threshold));
  check("[regression] ROC optimum sens/spec", r.optimum.sensitivity === 0.75 && r.optimum.specificity === 1);
}
{
  const km = kaplanMeier([5, 10, 15, 20], [1, 1, 0, 1]);
  check("[regression] KM step times", JSON.stringify(km.t) === "[0,5,10,20]", JSON.stringify(km.t));
  check("[regression] KM step survival", JSON.stringify(km.s) === "[1,0.75,0.5,0]", JSON.stringify(km.s));
  check("[regression] KM censored mark", JSON.stringify(km.censorT) === "[15]" && JSON.stringify(km.censorS) === "[0.5]");
}
{
  const notesFn = demingRegressionSpec.notes;
  const notes =
    typeof notesFn === "function"
      ? notesFn({ lambda: 0.25 }, [{ name: "X", values: [1, 2, 3] }, { name: "Y", values: [2, 4, 6] }], [])
      : String(notesFn);
  check("[regression] Deming notes state jackknife CIs and λ direction", notes.includes("jackknife") && notes.includes("λ = 0.25"), notes);
}
{
  const survivalAllCensored = table(
    ["Title", "X", "A", "B"],
    [["", "5", "0", "0"], ["", "10", "0", "0"], ["", "15", "0", "0"]],
  );
  const groups = survivalGroups(readTable(survivalAllCensored).columns);
  check(
    "[regression] survival all-censored is a loud error",
    !Array.isArray(groups) && groups.error.includes("No events were recorded"),
    JSON.stringify(groups),
  );
}

// ── Gap 1: Bland-Altman proportional bias + ratio analysis ─────────────────
{
  const propOf = BA.computeBlandAltmanProportionalBias;
  check("[BA] proportional-bias regression exists", typeof propOf === "function");
  const constantMeans = propOf?.([5, 5, 5, 5], [1, 2, 3, 4]);
  check("[BA] constant means → slope null (loud, not invented)", constantMeans?.slope === null, JSON.stringify(constantMeans));

  const pa = propOf?.(meansOf(baA, baB), diffsOf(baA, baB));
  check("[BA] fixture A slope (R lm oracle)", closeRel(pa?.slope, -0.017277707543194853), String(pa?.slope));
  check("[BA] fixture A slope SE (R lm oracle)", closeRel(pa?.slopeSe, 0.1657091564956462), String(pa?.slopeSe));
  check("[BA] fixture A intercept (R lm oracle)", closeRel(pa?.intercept, -0.1469658659924074), String(pa?.intercept));
  check("[BA] fixture A slope P (R pt oracle)", closeRel(pa?.slopeP, 0.9195254580026316), String(pa?.slopeP));

  const pb = propOf?.(meansOf(baA2, baB2), diffsOf(baA2, baB2));
  check("[BA] fixture B slope (R lm oracle)", closeRel(pb?.slope, 0.11311192829521029), String(pb?.slope));
  check("[BA] fixture B slope SE (R lm oracle)", closeRel(pb?.slopeSe, 0.008971404462170048), String(pb?.slopeSe));
  check("[BA] fixture B slope P ≈ 1.52e-5 (R pt oracle)", closeRel(pb?.slopeP, 0.000015246100299352617), String(pb?.slopeP));
  check("[BA] fixture B slope 95% CI excludes 0", pb != null && pb.slopeLo != null && pb.slopeHi != null && pb.slopeLo > 0, JSON.stringify(pb));

  const ratioOf = BA.computeBlandAltmanRatio;
  check("[BA] ratio analysis exists", typeof ratioOf === "function");
  const ra = ratioOf?.(baA, baB);
  check("[BA] fixture A geometric mean ratio (R oracle)", closeRel(ra?.geometricMeanRatio, 0.9711771987131932), String(ra?.geometricMeanRatio));
  check("[BA] fixture A percent bias", closeRel(ra?.percentBias, -2.882280128680681), String(ra?.percentBias));
  check("[BA] fixture A lower limit (%)", closeRel(ra?.lowerPercent, -7.923278946698642), String(ra?.lowerPercent));
  check("[BA] fixture A upper limit (%)", closeRel(ra?.upperPercent, 2.434702334199579), String(ra?.upperPercent));
  const rb = ratioOf?.(baA2, baB2);
  check("[BA] fixture B geometric mean ratio (R oracle)", closeRel(rb?.geometricMeanRatio, 1.1038976668985407), String(rb?.geometricMeanRatio));
  check("[BA] fixture B percent bias", closeRel(rb?.percentBias, 10.389766689854074), String(rb?.percentBias));
  check("[BA] zero value → ratio null (loud, not invented)", ratioOf?.([1, 0, 3], [1, 2, 3]) === null);
  check("[BA] negative value → ratio null", ratioOf?.([1, -2, 3], [1, 2, 3]) === null);

  // Sweep 128: the proportional-bias RSS comes from the centred arrays.
  // Shifting every mean by +1e15 (exact in doubles for these integer
  // deviations) must leave slope/SE/P unchanged — the raw
  // intercept + slope·mean RSS lost the ~0.01 residuals to cancellation
  // against ~1e15 terms and inflated the SE several-fold.
  const devs = [-3, -2, -1, 0, 1, 2, 3, 4];
  const propDiffs = devs.map((d, i) => 0.5 * d + [0.01, -0.02, 0.015, -0.005, 0.02, -0.01, 0.005, -0.015][i]);
  const propPlain = propOf?.(devs, propDiffs);
  const propShifted = propOf?.(devs.map((d) => 1e15 + d), propDiffs);
  check("[BA] proportional slope unchanged at means +1e15", closeRel(propShifted?.slope, propPlain?.slope ?? NaN), `${propShifted?.slope} vs ${propPlain?.slope}`);
  check("[BA] proportional slope SE unchanged at means +1e15", closeRel(propShifted?.slopeSe, propPlain?.slopeSe ?? NaN), `${propShifted?.slopeSe} vs ${propPlain?.slopeSe}`);
  check("[BA] proportional slope P unchanged at means +1e15", closeRel(propShifted?.slopeP, propPlain?.slopeP ?? NaN), `${propShifted?.slopeP} vs ${propPlain?.slopeP}`);

  // Sweep 128: log-ratios are log differences. The reciprocal extreme
  // pair (1e308/1e-308 and back) has geometric-mean ratio exactly 1;
  // log of the quotient overflowed to ±∞ and the mean came out NaN.
  const extreme = ratioOf?.([1e308, 1e-308], [1e-308, 1e308]);
  check("[BA] extreme reciprocal ratios → geometric mean ratio 1", closeRel(extreme?.geometricMeanRatio, 1), String(extreme?.geometricMeanRatio));
  check("[BA] extreme reciprocal ratios → finite sdLog", extreme != null && Number.isFinite(extreme.sdLog), String(extreme?.sdLog));
}
{
  // The runner carries the new rows and says them in its notes.
  const data = table(
    ["Title", "Method A", "Method B"],
    baA.map((v, i) => ["", String(v), String(baB[i])]),
  );
  const out = await BA.runBlandAltman(readTable(data).columns);
  const statOf = (label: string) => ("error" in out ? undefined : out.stats.find((s) => s.label === label)?.value);
  check("[BA] runner has no error", !("error" in out), "error" in out ? out.error : "");
  check("[BA] runner proportional slope row", closeRel(statOf("Proportional bias slope (difference on mean)"), -0.017277707543194853), String(statOf("Proportional bias slope (difference on mean)")));
  check("[BA] runner percent-bias row", closeRel(statOf("Bias (%)"), -2.882280128680681), String(statOf("Bias (%)")));
  check(
    "[BA] runner notes name both checks",
    !("error" in out) && out.notes.includes("Proportional bias (Bland & Altman 1995)") && out.notes.includes("Ratio analysis (Bland & Altman 1999"),
    "error" in out ? out.error : out.notes,
  );
  // A zero in either method: proportional rows stay, ratio rows go, note is loud.
  const withZero = table(
    ["Title", "Method A", "Method B"],
    [["", "0", "1"], ["", "2", "3"], ["", "4", "5"], ["", "6", "7"]],
  );
  const outZero = await BA.runBlandAltman(readTable(withZero).columns);
  check(
    "[BA] runner with a zero drops ratio rows and says why",
    !("error" in outZero) &&
      !outZero.stats.some((s) => s.label === "Bias (%)") &&
      outZero.stats.some((s) => s.label === "Proportional bias slope (difference on mean)") &&
      outZero.notes.includes("Ratio/percent analysis was not computed"),
    "error" in outZero ? outZero.error : outZero.notes,
  );
}

// ── Gap 2: Cox PH proportional-hazards assumption test ─────────────────────
{
  const cols = readTable(coxTable).columns;
  const out = await runCoxPH(cols, { time: "Time", status: "Status", covariates: ["Trt", "Age"] });
  const statOf = (label: string) => ("error" in out ? undefined : out.stats.find((s) => s.label === label)?.value);
  check("[CoxPH] run has no error", !("error" in out), "error" in out ? out.error : "");
  check("[CoxPH] PH global P (R cox.zph oracle)", closeRel(statOf("Proportional hazards test P (global)"), 0.8869273692919614), String(statOf("Proportional hazards test P (global)")));
  check("[CoxPH] PH P, Trt (R cox.zph oracle)", closeRel(statOf("Proportional hazards test P, Trt"), 0.8884830435501483), String(statOf("Proportional hazards test P, Trt")));
  check("[CoxPH] PH P, Age (R cox.zph oracle)", closeRel(statOf("Proportional hazards test P, Age"), 0.6417986938857165), String(statOf("Proportional hazards test P, Age")));
  check(
    "[CoxPH] notes report the test (no longer 'not tested')",
    !("error" in out) && out.notes.includes("cox.zph") && !out.notes.includes("not tested in this version"),
    "error" in out ? out.error : out.notes,
  );

  const one = await runCoxPH(cols, { time: "Time", status: "Status", covariates: ["Trt"] });
  const oneStat = (label: string) => ("error" in one ? undefined : one.stats.find((s) => s.label === label)?.value);
  check("[CoxPH] single-covariate PH global P (R oracle)", closeRel(oneStat("Proportional hazards test P (global)"), 0.8286497821345797), String(oneStat("Proportional hazards test P (global)")));

  const censored = await runCoxPH(readTable(coxAllCensored).columns, { time: "Time", status: "Status", covariates: ["Trt"] });
  check(
    "[regression] CoxPH all-censored is a loud error",
    "error" in censored && censored.error.includes("at least 2 events"),
    "error" in censored ? censored.error : "no error",
  );
}

// ── Gap 3: ROC graph positive class ────────────────────────────────────────
{
  const data = table(
    ["Title", "Outcome", "Score"],
    [
      ["", "1", "0.9"], ["", "1", "0.8"], ["", "1", "0.7"], ["", "1", "0.4"],
      ["", "0", "0.6"], ["", "0", "0.3"], ["", "0", "0.2"], ["", "0", "0.1"],
    ],
  );
  const trapezoidAuc = (opts: ReturnType<typeof newGraphOptions>) => {
    const fig = GRAPHS["roc-curve"].build(plotColumns(readTable(data), "roc-curve", opts, "column"), opts, paintOf(opts, 1));
    const trace = (fig.data as { x?: number[]; y?: number[] }[])[0];
    if (!trace?.x || !trace?.y) return null;
    let area = 0;
    for (let i = 1; i < trace.x.length; i++) area += ((trace.x[i] - trace.x[i - 1]) * (trace.y[i] + trace.y[i - 1])) / 2;
    return area;
  };
  const dflt = trapezoidAuc(newGraphOptions("roc-curve"));
  check("[ROC graph] default positive (largest) AUC 0.9375", dflt != null && closeRel(dflt, 0.9375), String(dflt));
  const flipped = trapezoidAuc({ ...newGraphOptions("roc-curve"), rocPositive: "0" });
  check("[ROC graph] rocPositive '0' mirrors the curve (AUC 0.0625)", flipped != null && closeRel(flipped, 0.0625), String(flipped));
  const bogus = trapezoidAuc({ ...newGraphOptions("roc-curve"), rocPositive: "no-such-label" });
  check("[ROC graph] unknown rocPositive falls back to the default", bogus != null && closeRel(bogus, 0.9375), String(bogus));
}
{
  // Round trip: rocPositive survives .hlx save/open (it is in the file
  // reader's OPTIONAL_OPTIONS, kind "text").
  const nodes: Record<string, ProjectNode> = {
    t1: {
      id: "t1",
      type: "table",
      name: "ROC data",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Outcome", "Score"], rows: [["", "1", "0.9"], ["", "0", "0.1"]] },
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "ROC",
      parentId: "t1",
      graphType: "roc-curve",
      graphOptions: { ...newGraphOptions("roc-curve"), rocPositive: "0" },
    },
  };
  const payload: ProjectFilePayload = { nodes, rootOrder: ["t1"], childOrder: { t1: ["g1"] }, activeNodeId: "g1" };
  const text = serializeProjectFile(payload);
  const reparsed = parseProjectFile(JSON.parse(text) as unknown);
  check(
    "[ROC graph] rocPositive round-trips through .hlx save/open",
    !("error" in reparsed) && reparsed.project.nodes.g1?.graphOptions?.rocPositive === "0",
    "error" in reparsed ? reparsed.error : JSON.stringify(reparsed.project.nodes.g1?.graphOptions?.rocPositive),
  );
}

console.log(failures === 0 ? "[parity2/survival-clinical] ALL PASS" : `[parity2/survival-clinical] ${failures} FAILURE(S)`);
process.exit(failures === 0 ? 0 : 1);
