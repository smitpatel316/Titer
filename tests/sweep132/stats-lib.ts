/// <reference types="node" />
// Sweep 132 lane pins (stats/lib): weighted through-origin weight
// normalization, Mann-Whitney per-group exact threshold, sets-blind
// graphs, replicate extent cap, Shapiro-Wilk power-of-two scale,
// covariance rescale order, transform prototype kinds, flush-lock
// future stamp, ingest zero buckets, cancellation classifier,
// materialize fallback collision, through-origin R² denominators,
// release-verify suffixes, telemetry session ownership handoff.
// Standalone: node --import tsx tests/sweep132/stats-lib.ts
import { readFileSync } from "node:fs";
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

import { linearRegressionSpec } from "../../src/stats/xy/linear-regression";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { graphsShowingDataSet } from "../../src/lib/dataset-manager";
import { xyDataSetAt } from "../../src/lib/dataset";
import { transformSentence } from "../../src/lib/transform";
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";
import { enqueueTelemetryPayload, type TelemetryPayload } from "../../src/lib/telemetry-schema";
import { setTelemetryConsent } from "../../src/lib/telemetry-consent";
import { validateTelemetryPayload } from "../../src/lib/telemetry-ingest";
import { isCancellationError } from "../../src/stats/mixed/mixed-effects";
import { materializeFractionsOfTotal, materializeNormalized } from "../../src/lib/materialize-result";
import { fitSummaryStatements } from "../../src/stats/xy/nonlinear-fit";
import { verifyChannelManifest } from "../../src/lib/release-verify";
import { beginTelemetrySession, markCleanExit, peekReliabilityState } from "../../src/lib/telemetry-reliability";

let pass = 0;
let fail = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  store.clear();
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");

// 1. weighted through-origin: weights normalized from ratios
// (sweep 133 supersedes the sweep-132 normalize-by-max(w), which
// could not rescue raw weights already Inf/0 at extreme Y)
await check("1 weighted through-origin normalizes weights (no Inf rescale)", () => {
  const code = linearRegressionSpec.rCode!(
    [
      { name: "X", values: [1e150, 2e150, 3e150] },
      { name: "Y", values: [1e-150, 2.1e-150, 2.9e-150] },
    ] as never,
    { forceOrigin: true, weights: "1/y2" } as never,
  );
  ok(code.includes("w<-(wref/y)^2"), code);
  ok(!code.includes("w*sc*sc"), code);
  ok(code.includes("rsd<-s$sigma*sc/wden"), "residSd restores the true weights via wden");
  const s = src("stats/xy/linear-regression.ts");
  ok(!s.includes("w<-w/mw"), "no normalize-by-max(w) left");
  ok(!s.includes("w<-w*sc*sc"), "no sc² weight rescale anywhere");
});

// 2. Mann-Whitney tied note: per-group <50 threshold
await check("2 tied Mann-Whitney note uses per-group threshold", () => {
  const notesOf = compareTwoGroupsSpec.notes as (p: unknown, g: unknown, c: unknown) => string;
  const tied = (n: number) => Array.from({ length: n }, (_, i) => i % 5);
  const note3030 = notesOf({ gaussian: false }, [
    { name: "A", values: tied(30) },
    { name: "B", values: tied(30).map((v) => (v + 1) % 5) },
  ], []);
  ok(/exact conditional/.test(note3030), note3030);
  const note5010 = notesOf({ gaussian: false }, [
    { name: "A", values: tied(50) },
    { name: "B", values: tied(10).map((v) => (v + 1) % 5) },
  ], []);
  ok(/normal approximation with tie correction/.test(note5010), note5010);
});

// 3. sets-blind graph with stale sets filter does not show that set
await check("3 graphsShowingDataSet ignores stale sets on sets-blind graphs", () => {
  const data = { columns: ["", "A", "B", "C", "D"], rows: [["r", "1", "2", "3", "4"]] };
  const nodes = {
    t: { type: "table", tableType: "multiple", data },
    bubble: {
      type: "graph", graphType: "bubble-plot",
      graphOptions: { xVariable: "A", yVariable: "B", bubbleSizeVariable: "C", sets: ["D"] },
    },
    t2: { type: "table", tableType: "column", data },
    plain: { type: "graph", graphType: "heatmap", graphOptions: { sets: ["D"] } },
  } as never;
  deepStrictEqual(graphsShowingDataSet(nodes, { t: ["bubble"] }, "t", "D"), [], "bubble ignores its stale sets filter");
  deepStrictEqual(graphsShowingDataSet(nodes, { t: ["bubble"] }, "t", "A"), ["bubble"]);
  deepStrictEqual(graphsShowingDataSet(nodes, { t2: ["plain"] }, "t2", "D"), ["plain"], "ordinary sets filter still counts");
});

// 4. replicate extent caps the family; fractional extent is no proof
await check("4 xyDataSetAt extent caps replicates", () => {
  const col = (name: string) => ({ name, cells: [], byRow: [], values: [1], rows: [0] }) as never;
  const cols = ["X", "Dose", "Dose_1", "Dose_2", "Dose_3"].map(col);
  deepStrictEqual(xyDataSetAt(cols, 2, "Dose", 2)?.columns.map((c) => c.name), ["Dose_1", "Dose_2"]);
  strictEqual(xyDataSetAt(cols, 2, "Dose", 2.5), undefined, "fractional extent keeps the stale-column guard");
  deepStrictEqual(xyDataSetAt(cols, 2, "Dose", 3)?.columns.map((c) => c.name), ["Dose_1", "Dose_2", "Dose_3"]);
});

// 5. Shapiro-Wilk exact power-of-two scale + tryCatch (R string pin)
await check("5 Shapiro-Wilk scales by a power of two with tryCatch", () => {
  const s = src("stats/report/checks.ts");
  ok(s.includes("x<-x/2^floor(log2(s))"), "power-of-two scale");
  ok(s.includes("tryCatch(shapiro.test(x)$p.value,error=function(e)NA)"), "tryCatch to NA");
  ok(!s.includes("x<-x/s;shapiro.test"), "no divide-by-max");
});

// 6. covariance rescale tries both orders (source pin; runner needs R)
await check("6 covariance rescale tries both factor orders", () => {
  const s = src("stats/multiple/multiple-regression.ts");
  ok(s.includes("applyCoef(applyCoef(x, i), j)"), "i-then-j");
  ok(s.includes("applyCoef(applyCoef(x, j), i)"), "j-then-i fallback");
});

// 7. transformSentence prototype kinds
await check("7 transformSentence rejects prototype kinds", () => {
  for (const kind of ["constructor", "toString", "hasOwnProperty"]) {
    const s = transformSentence({ kind } as never, "column" as never, "Table 1");
    ok(s.includes("by a transform this version doesn't know"), `${kind}: ${s}`);
  }
  ok(transformSentence({ kind: "log10" } as never, "column" as never, "Table 1").includes("logarithm"));
});

// 8. flush lock future stamp is expired
await check("8 flush proceeds past a future-dated lock", async () => {
  store.set("titer.telemetry.asked", "1"); // notice settled (sweep 163)
  setTelemetryConsent("usage", true);
  const payload = { v: 1, day: "2026-12-15", platform: "macos", arch: "arm64", appVersion: "2.6.2", osMajor: 15, usage: { analysesRunByType: { anova: 1 } } } as TelemetryPayload;
  ok(enqueueTelemetryPayload(payload));
  store.set("titer.telemetry-flush-lock-v1", JSON.stringify({ token: "stale", at: Date.now() + 3_600_000 }));
  let posts = 0;
  const outcome = await flushTelemetryQueue({ today: "2026-12-16", post: async () => { posts++; return true; } });
  strictEqual(outcome, "sent");
  strictEqual(posts, 1);
});

// 9. ingest zero buckets carry no signal
await check("9 ingest rejects zero-bucket-only payloads", () => {
  const base = { v: 1, day: "2026-12-15", platform: "macos", arch: "arm64", appVersion: "2.6.2", osMajor: 15 };
  strictEqual(validateTelemetryPayload({ ...base, usage: { mcpDistinctToolsBucket: "0" } }).ok, false);
  strictEqual(validateTelemetryPayload({ ...base, usage: { pluginsEnabledBucket: "0" } }).ok, false);
  strictEqual(validateTelemetryPayload({ ...base, usage: { mcpDistinctToolsBucket: "1-5" } }).ok, true);
});

// 10. cancellation classifier matches only the wrapped phrasing
await check("10 isCancellationError ignores unrelated cancel mentions", () => {
  strictEqual(isCancellationError(new Error("Installing pbkrtest failed: download cancelled by registry")), false);
  strictEqual(isCancellationError(new Error("Installing “pbkrtest” failed: The calculation was cancelled.")), true);
  strictEqual(isCancellationError(new Error("network unreachable")), false);
});

// 11. materialize fallback cannot overwrite a valid-index row
await check("11 materialize fallback avoids taken positions", () => {
  const t = materializeNormalized({
    column: "A", method: "m", reference: 0, asPercent: false, referenceDescription: "",
    rows: [
      { row: "A", original: 1, normalized: 1, sourceIndex: 1 },
      { row: "B", original: 2, normalized: 2, sourceIndex: -5 },
    ],
  } as never);
  const titles = t.table.rows.map((r) => r[0]);
  ok(titles.includes("A") && titles.includes("B"), `both rows survive: ${JSON.stringify(t.table.rows)}`);
  const f = materializeFractionsOfTotal({
    column: "A", total: 1, format: "fraction", ci: "none",
    rows: [
      { row: "A", value: 0.5, rowValue: 0.5, sourceIndex: 1 },
      { row: "B", value: 0.25, rowValue: 0.25, sourceIndex: -5 },
    ],
  } as never);
  const bRow = f.table.rows.find((r) => r[0] === "B");
  ok(bRow && bRow.includes("0.25"), `extras align with B: ${JSON.stringify(f.table.rows)}`);
});

// 12. through-origin R² uncentered for weighted / summary fits
await check("12 fitSummaryStatements uncentered R² weighted and summary", () => {
  const spec = { kind: "lm", noIntercept: true } as never;
  const weighted = fitSummaryStatements(spec, true);
  ok(weighted.includes("1-ss/(sum(w*y^2))"), weighted);
  ok(weighted.includes("all(y==0)"), "constant nonzero Y defined");
  const summary = fitSummaryStatements(spec, true, [10, 5]);
  ok(summary.includes("1-ss/(sum(w*y^2)+10)"), summary);
  const intercept = fitSummaryStatements({ kind: "lm" } as never, true);
  ok(intercept.includes("1-ss/sst"), "intercept weighted unchanged");
  ok(intercept.includes("all(y==y[1])"), "intercept constant guard unchanged");
});

// 13. release-verify suffixes
await check("13 release-verify rejects version suffix continuations", () => {
  const sha = "a".repeat(64);
  const manifestWith = (url: string) =>
    ({
      version: "2.6.1", build: 74,
      update: { url, sha256: sha, size: 1 },
      full: { url: "https://titer.smitpatel.net/Titer-2.6.1.dmg", sha256: sha, size: 1 },
    }) as never;
  for (const bad of ["Titer-2.6.1a-mac.zip", "Titer-2.6.1.-mac.zip", "Titer-2.6.1_evil.zip", "Titer-2.6.10-mac.zip"]) {
    const issues = verifyChannelManifest(manifestWith(`https://titer.smitpatel.net/${bad}`), { version: "2.6.1", build: 74 });
    ok(issues.some((i) => i.includes("does not name version 2.6.1")), `${bad}: ${JSON.stringify(issues)}`);
  }
  deepStrictEqual(
    verifyChannelManifest(manifestWith("https://titer.smitpatel.net/Titer-2.6.1-mac.zip"), { version: "2.6.1", build: 74 }),
    [],
  );
});

// 14. session ownership transfers to a surviving window
await check("14 closing project-1 hands the session marker to project-2", () => {
  setTelemetryConsent("reliability", true);
  const when = new Date(2026, 11, 15, 10, 0, 0);
  beginTelemetrySession(when, "project-1");
  beginTelemetrySession(when, "project-2");
  markCleanExit("project-1");
  let state = peekReliabilityState();
  strictEqual(state.days["2026-12-15"]?.sessionsStarted, 1, "one session");
  strictEqual(state.days["2026-12-15"]?.cleanExits ?? 0, 0, "no clean exit while a window survives");
  ok(state.pendingDay, "marker survives the handoff");
  markCleanExit("project-2");
  state = peekReliabilityState();
  strictEqual(state.days["2026-12-15"]?.cleanExits, 1, "survivor's clean exit counts");
  strictEqual(state.pendingDay, null, "marker cleared by last window");
});
await check("14 crash in the surviving window is counted next launch", () => {
  setTelemetryConsent("reliability", true);
  const when = new Date(2026, 11, 15, 10, 0, 0);
  beginTelemetrySession(when, "project-1");
  beginTelemetrySession(when, "project-2");
  markCleanExit("project-1");
  // project-2 crashes (no clean exit); the next launch begins as
  // project-1 (the launch window), NOT as the dead owner — sweep 133
  // fixed this pin, which began as project-2 and so never exercised
  // the handoff wedge it claimed to cover.
  beginTelemetrySession(when, "project-1");
  const state = peekReliabilityState();
  strictEqual(state.days["2026-12-15"]?.crashes, 1, "survivor crash counted");
  strictEqual(state.days["2026-12-15"]?.sessionsStarted, 2, "relaunch session counted");
});

console.log(`\nsweep132 stats-lib: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
