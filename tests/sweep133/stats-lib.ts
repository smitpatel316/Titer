/// <reference types="node" />
// Sweep 133 lane pins (stats/lib): telemetry handoff wedge,
// Clopper–Pearson skewed huge shapes, frequency-distribution
// extremes, linear-regression weight overflow/underflow, robust
// no-intercept R², Mann-Whitney note scope, materialize duplicate
// sourceIndex, release-verify per-arch assets + query bypass,
// replicate extent cap.
// Standalone: node --import tsx tests/sweep133/stats-lib.ts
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

import { beginTelemetrySession, markCleanExit, peekReliabilityState } from "../../src/lib/telemetry-reliability";
import { setTelemetryConsent } from "../../src/lib/telemetry-consent";
import { clopperPearsonCI, betaQuantile } from "../../src/stats/proportion-ci";
import { computeFrequencyBins, prettyBreaks, sturgesCount } from "../../src/stats/column/frequency-distribution";
import { linearRegressionSpec } from "../../src/stats/xy/linear-regression";
import { irlsR2Statements } from "../../src/stats/xy/nonlinear-fit";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { materializeFractionsOfTotal, materializeNormalized } from "../../src/lib/materialize-result";
import { verifyChannelManifest } from "../../src/lib/release-verify";
import { xyDataSetAt } from "../../src/lib/dataset";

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
const relClose = (got: number, want: number, tol: number, label: string) =>
  ok(Math.abs(got / want - 1) < tol, `${label}: got ${got}, want ${want}`);

// 1. Session handoff wedge: owner transfers to project-2, it crashes,
// the next launch (project-1) must count the crash + a new session —
// not file itself as a sibling of the dead owner forever.
await check("1 handoff crash counted on project-1 relaunch", () => {
  setTelemetryConsent("reliability", true);
  const when = new Date(2026, 11, 15, 10, 0, 0);
  beginTelemetrySession(when, "project-1");
  beginTelemetrySession(when, "project-2");
  markCleanExit("project-1");
  // project-2 crashes (no clean exit); next launch is project-1.
  beginTelemetrySession(when, "project-1");
  const state = peekReliabilityState();
  strictEqual(state.days["2026-12-15"]?.crashes, 1, "survivor crash counted");
  strictEqual(state.days["2026-12-15"]?.sessionsStarted, 2, "relaunch session counted");
  // And the relaunched session can exit cleanly (not wedged).
  markCleanExit("project-1");
  strictEqual(peekReliabilityState().days["2026-12-15"]?.cleanExits, 1, "relaunch exits clean");
  strictEqual(peekReliabilityState().pendingDay, null, "marker cleared");
});

// 2. Clopper–Pearson at skewed huge shapes (Gamma limit, not
// Cornish–Fisher). True values from SciPy beta.ppf.
await check("2 CP skewed huge shapes match SciPy", () => {
  const a = clopperPearsonCI(1, 1e13)!;
  relClose(a[0], 2.531780798428984e-15, 1e-9, "CP(1,1e13) low");
  relClose(a[1], 5.571643390937625e-13, 1e-9, "CP(1,1e13) high");
  const b = clopperPearsonCI(0.001, 1e13);
  ok(b !== null, "CP(0.001,1e13) is an interval, not inverted-to-null");
  ok(b![0] >= 0 && b![0] < 1e-300, `CP(0.001,1e13) low ~0: ${b![0]}`);
  relClose(b![1], 3.6909825588207014e-13, 1e-9, "CP(0.001,1e13) high");
  const c = clopperPearsonCI(1, 1e308)!;
  relClose(c[0], 2.531780798429e-310, 1e-9, "CP(1,1e308) low");
  relClose(c[1], 5.571643390938898e-308, 1e-9, "CP(1,1e308) high");
  const mirror = betaQuantile(0.975, 1e13, 1);
  ok(mirror < 1 && mirror > 1 - 1e-14, `mirror skewed quantile: ${mirror}`);
});

// 3. Frequency extremes: [-1e308, 1e308] auto and count modes count
// every value instead of throwing RangeError / NaN edges.
await check("3 frequency bins at ±1e308 (auto and count)", () => {
  for (const params of [{ binMode: "auto" }, { binMode: "count", binCount: 5 }] as never[]) {
    const { bins, edges } = computeFrequencyBins([-1e308, 0, 1e308], params);
    strictEqual(bins.reduce((s, b) => s + b.count, 0), 3, `counts sum: ${JSON.stringify(bins)}`);
    ok(edges.length >= 2 && edges.every((e) => Number.isFinite(e)), `finite edges: ${edges}`);
    ok(edges.every((e, i) => i === 0 || e > edges[i - 1]!), `increasing edges: ${edges}`);
  }
});

// 4. Weight overflow/underflow twins: 1/y² at y ~ 1e±200. The R code
// builds normalized ratio weights in every branch; the through-origin
// slope for x=[1,2,3], y=[1,2.1,2.9]·1e±200 is 1.0032512785e±200
// (hand-checked: Σwxy/Σwx² with w=(1, 1/2.1², 1/2.9²)).
await check("4 linear weights normalized from ratios (both twins)", () => {
  const w = [1, 1 / 2.1 ** 2, 1 / 2.9 ** 2];
  const x = [1, 2, 3];
  const y = [1, 2.1, 2.9];
  const slope =
    w.reduce((s, wi, i) => s + wi * x[i]! * y[i]!, 0) / w.reduce((s, wi, i) => s + wi * x[i]! ** 2, 0);
  ok(Math.abs(slope - 1.0032512785494407) < 1e-12, `oracle slope ${slope}`);
  for (const mag of [1e200, 1e-200]) {
    const code = linearRegressionSpec.rCode!(
      [
        { name: "X", values: [1, 2, 3] },
        { name: "Y", values: [1 * mag, 2.1 * mag, 2.9 * mag] },
      ] as never,
      { forceOrigin: true, weights: "1/y2" } as never,
    );
    ok(code.includes("w<-(wref/y)^2"), code);
    ok(!code.includes("1/y^2"), "no raw 1/y^2 anywhere");
    ok(code.includes("rsd<-s$sigma*sc/wden"), "residSd divides by the sqrt factor");
  }
  const centered = linearRegressionSpec.rCode!(
    [
      { name: "X", values: [1, 2, 3] },
      { name: "Y", values: [1e200, 2.1e200, 2.9e200] },
    ] as never,
    { weights: "1/y2" } as never,
  );
  ok(centered.includes("w<-(wref/y)^2"), centered);
  ok(centered.includes("rsd<-s$sigma*sy/wden"), "centered residSd restores weights too");
  const s = src("stats/xy/linear-regression.ts");
  ok(!s.includes("sqrt(wm)"), "no sqrt(max(w)) restoration left");
  for (const frag of ["w<-wref/y", "w<-(wref/y)^2", "w<-wref/x", "w<-(wref/x)^2"]) {
    ok(s.includes(frag), `scheme present: ${frag}`);
  }
});

// 5. Robust/Poisson R² keeps the uncentered denominator for
// no-intercept models: y=[2,2,2], x=[1,2,3] through the origin has
// ss=12/7, uncentered sst=12, R²=0.857143 (centered sst=0 → NA).
await check("5 irls R² uncentered when noIntercept", () => {
  ok(Math.abs(1 - 12 / 7 / 12 - 0.8571428571428571) < 1e-15, "oracle R²");
  const noInt = irlsR2Statements({ noIntercept: true } as never);
  ok(noInt.includes("sst<-sum(y^2)"), noInt);
  ok(noInt.includes("all(y==0)"), "all-zero guard, not constant-Y");
  ok(!noInt.includes("mean(y)"), "no centered denominator");
  const withInt = irlsR2Statements({} as never);
  ok(withInt.includes("sst<-sum((y-mean(y))^2)"), withInt);
  ok(withInt.includes("all(y==y[1])"), "constant-Y guard kept");
  const logNoInt = irlsR2Statements({ noIntercept: true, logY: true } as never);
  ok(logNoInt.includes("sst<-sum(log(y)^2)"), logNoInt);
});

// 6. Mann-Whitney tied note reads only the two compared groups.
await check("6 MW tied note ignores third group", () => {
  const notesOf = compareTwoGroupsSpec.notes as (p: unknown, g: unknown, c: unknown) => string;
  const note = notesOf({ gaussian: false }, [
    { name: "A", values: [1, 2, 3] },
    { name: "B", values: [4, 5, 6] },
    { name: "C", values: [1, 1, 4] },
  ], []);
  ok(!/Tied values present/.test(note), `third group's ties must not leak: ${note}`);
  const tiedPair = notesOf({ gaussian: false }, [
    { name: "A", values: [1, 2, 2] },
    { name: "B", values: [4, 5, 6] },
    { name: "C", values: Array.from({ length: 60 }, (_, i) => i + 100) },
  ], []);
  ok(/exact conditional/.test(tiedPair), `large third group must not force approximation: ${tiedPair}`);
});

// 7. sturgesCount(NaN) and prettyBreaks at constant 1e308.
await check("7 sturgesCount NaN floor; prettyBreaks constant 1e308", () => {
  strictEqual(sturgesCount(NaN), 1);
  strictEqual(sturgesCount(0), 1);
  strictEqual(sturgesCount(-5), 1);
  strictEqual(sturgesCount(Infinity), 1);
  strictEqual(sturgesCount(8), 4);
  const breaks = prettyBreaks(1e308, 1e308, 10);
  strictEqual(breaks.length, 2);
  ok(breaks[0]! < 1e308 && breaks[1]! > 1e308, `distinct breaks around 1e308: ${breaks}`);
  deepStrictEqual(prettyBreaks(42, 42, 5), [41, 43], "ordinary constant unchanged");
});

// 8. Duplicate valid sourceIndex: both rows survive, extras follow
// their own row (rowValue ≠ value so a mix-up would show).
await check("8 materialize duplicate sourceIndex keeps both rows", () => {
  const t = materializeNormalized({
    column: "A", method: "m", reference: 0, asPercent: false, referenceDescription: "",
    rows: [
      { row: "A", original: 1, normalized: 11, sourceIndex: 0 },
      { row: "B", original: 2, normalized: 22, sourceIndex: 0 },
    ],
  } as never);
  const titles = t.table.rows.map((r) => r[0]);
  ok(titles.includes("A") && titles.includes("B"), `both rows survive: ${JSON.stringify(t.table.rows)}`);
  const f = materializeFractionsOfTotal({
    column: "A", total: 1, format: "fraction", ci: "none",
    rows: [
      { row: "A", value: 0.5, rowValue: 0.11, sourceIndex: 0 },
      { row: "B", value: 0.25, rowValue: 0.22, sourceIndex: 0 },
    ],
  } as never);
  const aRow = f.table.rows.find((r) => r[0] === "A")!;
  const bRow = f.table.rows.find((r) => r[0] === "B")!;
  ok(aRow.includes("0.5") && aRow.includes("0.11"), `A extras align: ${JSON.stringify(aRow)}`);
  ok(bRow.includes("0.25") && bRow.includes("0.22"), `B extras align: ${JSON.stringify(bRow)}`);
});

// 9. Release-verify: per-arch assets checked; query-string version
// does not vouch for a misnamed asset.
await check("9 release-verify per-arch assets and query bypass", () => {
  const sha = "a".repeat(64);
  const asset = (url: string) => ({ url, sha256: sha, size: 1 });
  const base = {
    version: "2.6.1", build: 74,
    update: asset("https://titer.smitpatel.net/Titer-2.6.1-mac.zip"),
    full: asset("https://titer.smitpatel.net/Titer-2.6.1.dmg"),
  };
  deepStrictEqual(
    verifyChannelManifest(
      {
        ...base,
        updateArm64: asset("https://titer.smitpatel.net/Titer-2.6.1-arm64-mac.zip"),
        updateX64: asset("https://titer.smitpatel.net/Titer-2.6.1-x64-mac.zip"),
      } as never,
      { version: "2.6.1", build: 74 },
    ),
    [],
    "good per-arch assets pass",
  );
  const badArch = verifyChannelManifest(
    { ...base, updateArm64: asset("https://evil.example.com/Titer-2.6.1-arm64-mac.zip") } as never,
    { version: "2.6.1", build: 74 },
  );
  ok(badArch.some((i) => i.includes("updateArm64")), `off-host arm64 flagged: ${JSON.stringify(badArch)}`);
  const staleArch = verifyChannelManifest(
    { ...base, updateX64: asset("https://titer.smitpatel.net/Titer-2.6.0-x64-mac.zip") } as never,
    { version: "2.6.1", build: 74 },
  );
  ok(staleArch.some((i) => i.includes("updateX64")), `stale x64 flagged: ${JSON.stringify(staleArch)}`);
  const query = verifyChannelManifest(
    { ...base, update: asset("https://titer.smitpatel.net/evil.zip?x=Titer-2.6.1-mac.zip") } as never,
    { version: "2.6.1", build: 74 },
  );
  ok(
    query.some((i) => i.includes("does not name version 2.6.1")),
    `query bypass flagged: ${JSON.stringify(query)}`,
  );
});

// 10. Replicate extent larger than the columns present is no proof.
await check("10 xyDataSetAt extent capped by columns present", () => {
  const col = (name: string) => ({ name, cells: [], byRow: [], values: [1], rows: [0] }) as never;
  const cols = ["X", "Dose", "Dose_1", "Dose_2", "Dose_3"].map(col);
  strictEqual(xyDataSetAt(cols, 2, "Dose", 1e9), undefined, "huge extent keeps the stale-column guard");
  strictEqual(xyDataSetAt(cols, 2, "Dose", 4), undefined, "extent past the last column is no proof");
  deepStrictEqual(xyDataSetAt(cols, 2, "Dose", 3)?.columns.map((c) => c.name), ["Dose_1", "Dose_2", "Dose_3"]);
  deepStrictEqual(xyDataSetAt(cols, 2, "Dose", 2)?.columns.map((c) => c.name), ["Dose_1", "Dose_2"]);
});

console.log(`\nsweep133 stats-lib: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
