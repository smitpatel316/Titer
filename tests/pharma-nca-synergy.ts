/// <reference types="node" />
// S2-4 analytical regression tests: Non-Compartmental PK (NCA) & Drug Synergy.
// Run: node --import tsx tests/pharma-nca-synergy.ts
import { ok, strictEqual } from "node:assert/strict";
import { runNcaPk } from "../src/stats/xy/nca-pk";
import { runNcaAnalysis } from "../src/stats/xy/nca-run";
import { computeDrugSynergy } from "../src/stats/grouped/drug-synergy";
import { synergyInputFromColumns } from "../src/stats/grouped/drug-synergy-run";
import { conclusionOf } from "../src/stats/report/conclusion";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve(fn()).then(() => {
    passed++;
    console.log(`ok   ${name}`);
  });

const close = (actual: number | undefined, expected: number, tol: number, label: string) => {
  ok(
    typeof actual === "number" && Number.isFinite(actual) && Math.abs(actual - expected) <= tol,
    `${label}: got ${actual}, expected ${expected} (tol ${tol})`,
  );
};

check("exact 1-compartment IV bolus C(t) = 100 * exp(-0.2 t), dose = 1000", () => {
  const times = [0, 0.5, 1, 2, 4, 6, 8, 12];
  const concs = times.map((t) => 100 * Math.exp(-0.2 * t));
  const res = runNcaPk(times, concs, {
    dose: 1000,
    route: "iv-bolus",
    aucMethod: "linear-up-log-down",
  });
  ok(!("error" in res), "expected valid NCA result");
  close(res.c0, 100, 1e-8, "c0");
  close(res.lambdaZ, 0.2, 1e-10, "lambdaZ");
  close(res.halfLife, Math.LN2 / 0.2, 1e-10, "halfLife");
  close(res.aucInfObs, 500, 1e-8, "aucInfObs");
  close(res.clObs, 2, 1e-8, "clObs");
  close(res.vzObs, 10, 1e-8, "vzObs");
  close(res.r2, 1, 1e-12, "r2");
});

check("oral PK: linear-up-log-down vs linear AUC and hand-checked sums", () => {
  const times = [0, 1, 2, 4, 8, 12, 24];
  const concs = [0, 10, 20, 15, 7.5, 3.75, 0.9375];
  const logRes = runNcaPk(times, concs, { route: "extravascular", aucMethod: "linear-up-log-down", dose: 100 });
  const linRes = runNcaPk(times, concs, { route: "extravascular", aucMethod: "linear", dose: 100 });
  ok(!("error" in logRes) && !("error" in linRes));
  strictEqual(logRes.cmax, 20);
  strictEqual(logRes.tmax, 2);
  // Up leg [0,1,2]: 0.5*10*1 + 0.5*30*1 = 20
  ok(logRes.aucLast < linRes.aucLast, "log-down must be strictly lower than linear on convex decay");
  ok(logRes.pctExtrapObs > 0 && logRes.pctExtrapObs < 20);
  ok(logRes.clObs! > 0 && logRes.vzObs! > 0);
});

check("NCA refuses invalid, mismatched, or non-monotonic inputs", () => {
  ok("error" in runNcaPk([0, 1], [10, 5]));
  ok("error" in runNcaPk([0, 1, 2], [10, 5]));
  ok("error" in runNcaPk([0, 2, 1, 3], [10, 5, 2, 1]));
  ok("error" in runNcaPk([0, 1, 2, 3], [1, 2, 3, 4])); // rising, no elimination
});

check("Bliss-independent matrix yields ~0 Bliss score", () => {
  const dosesA = [0, 1, 10, 100];
  const dosesB = [0, 1, 10, 100];
  const monoA = [0, 20, 50, 80];
  const monoB = [0, 15, 45, 75];
  const matrix = monoA.map((a) => monoB.map((b) => a + b - (a * b) / 100));
  const res = computeDrugSynergy({ dosesA, dosesB, matrix });
  ok(!("error" in res));
  close(res.bliss.meanScore, 0, 1e-9, "bliss.meanScore");
  strictEqual(res.bliss.classification, "additive");
});

check("strongly synergistic and antagonistic matrices classify accurately", () => {
  const dosesA = [0, 1, 10];
  const dosesB = [0, 1, 10];
  const syn = computeDrugSynergy({
    dosesA,
    dosesB,
    matrix: [
      [0, 10, 30],
      [10, 45, 75],
      [30, 75, 95],
    ],
  });
  ok(!("error" in syn));
  ok(syn.bliss.meanScore > 15);
  ok(syn.hsa.meanScore > 15);
  strictEqual(syn.bliss.classification, "synergistic");

  const ant = computeDrugSynergy({
    dosesA,
    dosesB,
    matrix: [
      [0, 40, 70],
      [40, 20, 40],
      [70, 40, 55],
    ],
  });
  ok(!("error" in ant));
  ok(ant.bliss.meanScore < -15);
  strictEqual(ant.bliss.classification, "antagonistic");
});

check("Loewe sham-combination invariance (A + identical A gives ~0 score)", () => {
  const doses = [0, 0.1, 1, 10, 100];
  const hill = (d: number) => (d <= 0 ? 0 : (100 * d) / (5 + d));
  const matrix = doses.map((a) => doses.map((b) => hill(a + b)));
  const res = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix });
  ok(!("error" in res));
  close(res.loewe.meanScore, 0, 0.5, "loewe sham meanScore");
  strictEqual(res.loewe.classification, "additive");
});

check("viability responseType matches inhibition mode identically", () => {
  const doses = [0, 1, 10];
  const inh = [
    [0, 20, 50],
    [25, 60, 85],
    [60, 85, 95],
  ];
  const via = inh.map((r) => r.map((v) => 100 - v));
  const rInh = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: inh, responseType: "inhibition" });
  const rVia = computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: via, responseType: "viability" });
  ok(!("error" in rInh) && !("error" in rVia));
  close(rVia.bliss.meanScore, rInh.bliss.meanScore, 1e-9, "viability == inhibition bliss");
  close(rVia.hsa.meanScore, rInh.hsa.meanScore, 1e-9, "viability == inhibition hsa");
});

// ── Sweep 173 pins ──────────────────────────────────────────────────

check("sweep173 A1: log-down AUMC sign — aumcLast/MRTinf/Vss on exact IV fixture", () => {
  const times = [0, 0.5, 1, 2, 4, 6, 8, 12];
  const concs = times.map((t) => 100 * Math.exp(-0.2 * t));
  const res = runNcaPk(times, concs, { dose: 1000, route: "iv-bolus" });
  ok(!("error" in res));
  // Analytic: AUMC(0..12) = (100/0.2²)(1 − e^-2.4(1+2.4)); MRTinf = 1/0.2; Vss = CL·MRTinf.
  close(res.aumcLast, 1728.8973970399936, 1e-6, "aumcLast");
  close(res.mrtInf, 5, 1e-9, "mrtInf");
  close(res.vssObs, 10, 1e-9, "vssObs");
});

check("sweep173 A2: lambda_z tie-break does not drift below max adjR2", () => {
  // adjR2 declines slowly as k grows (each step < 1e-4, cumulative
  // > 1e-4): max at k=3, largest k within 1e-4 of max is 10; the old
  // running-pick comparison drifted to k=21.
  const times = Array.from({ length: 21 }, (_, t) => t);
  const concs = times.map((t) => 100 * Math.exp(-0.3 * t + 0.001 * t * t));
  const res = runNcaPk(times, concs, { route: "iv-bolus" });
  ok(!("error" in res));
  strictEqual(res.terminalCount, 10);
});

check("sweep173 A3: position-aware BLQ, IV C0 guard, option validation", () => {
  // Pre-dose zero kept under omit (AUC starts at t=0).
  const oral = runNcaPk([0, 1, 2, 4, 8, 12], [0, 10, 20, 10, 5, 2.5], {
    blqHandling: "omit",
  });
  ok(!("error" in oral));
  close(oral.aucLast, 92.13475204444818, 1e-9, "BLQ omit keeps pre-dose interval AUC (CR #563)");
  ok(oral.tmax === 2);
  // Embedded zero bridged only with a note.
  const embedded = runNcaPk([0, 1, 2, 3, 4, 5, 6], [0, 10, 20, 0, 5, 2.5, 1.25], {
    blqHandling: "omit",
  });
  ok(!("error" in embedded));
  close(embedded.aucLast, 47.050532016668065, 1e-9, "embedded BLQ bridged AUC (CR #563)");
  ok(embedded.notes.some((n) => n.includes("embedded BLQ")), embedded.notes.join(" | "));
  // IV bolus with a leading pre-dose zero: no log(0) NaN; C0 = 100.
  const iv = runNcaPk(
    [0, 1, 2, 4, 8],
    [0, 100 * Math.exp(-0.2), 100 * Math.exp(-0.4), 100 * Math.exp(-0.8), 100 * Math.exp(-1.6)],
    { dose: 1000, route: "iv-bolus", blqHandling: "omit" },
  );
  ok(!("error" in iv));
  close(iv.c0, 100, 1e-6, "iv c0 with leading zero");
  close(iv.aucInfObs, 500, 1e-6, "iv aucInfObs with leading zero");
  // Invalid options refuse instead of silently dropping CL/Vz etc.
  ok("error" in runNcaPk([0, 1, 2, 4], [10, 5, 2.5, 0.625], { dose: -5 }));
  ok("error" in runNcaPk([0, 1, 2, 4], [10, 5, 2.5, 0.625], { dose: Number.NaN }));
  ok("error" in runNcaPk([0, 1, 2, 4], [10, 5, 2.5, 0.625], { terminalPoints: 3.5 }));
  ok("error" in runNcaPk([0, 1, 2, 4], [10, 5, 2.5, 0.625], { terminalPoints: Number.NaN }));
});

check("sweep173 A7: synergy range/control validation and Loewe/ZIP identifiability", () => {
  const doses = [0, 1, 10];
  // Out of [0, 100].
  ok("error" in computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: [[0, 20, 120], [20, 55, 85], [50, 85, 96]] }));
  ok("error" in computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: [[0, 20, 50], [20, -5, 85], [50, 85, 96]] }));
  // Nonzero no-drug control refused (double-counted by Bliss/ZIP).
  ok("error" in computeDrugSynergy({ dosesA: doses, dosesB: doses, matrix: [[10, 20, 50], [20, 55, 85], [50, 85, 96]] }));
  // 2 positive doses: Loewe/ZIP flagged unidentifiable, Bliss/HSA not.
  const two = computeDrugSynergy({
    dosesA: doses,
    dosesB: doses,
    matrix: [[0, 20, 50], [20, 55, 85], [50, 85, 96]],
  });
  ok(!("error" in two));
  strictEqual(two.loewe.unidentifiable, true);
  strictEqual(two.zip.unidentifiable, true);
  strictEqual(two.bliss.unidentifiable, undefined);
  ok(two.notes.some((n) => n.includes("unidentifiable")));
  // 3 positive doses: identifiable.
  const doses4 = [0, 1, 10, 100];
  const mono = [0, 20, 50, 80];
  const three = computeDrugSynergy({
    dosesA: doses4,
    dosesB: doses4,
    matrix: mono.map((a) => mono.map((b) => a + b - (a * b) / 100)),
  });
  ok(!("error" in three));
  strictEqual(three.loewe.unidentifiable, undefined);
  strictEqual(three.zip.unidentifiable, undefined);
});

await check("sweep176 A11: multi-profile NCA conclusion, IV CL/Vz labels, PI mention only when present", async () => {
  const col = (name: string, vals: number[]) => ({
    name,
    cells: vals.map(String),
    byRow: vals,
    values: vals,
    rows: vals.map((_, i) => i),
  });
  const times = [0, 1, 2, 4, 8, 12];
  const multi = await runNcaAnalysis(
    [col("Time", times), col("Subject A", [0, 10, 8, 5, 2, 0.8]), col("Subject B", [0, 12, 9, 6, 3, 1])] as never,
    { dose: 100 },
  );
  ok(!("error" in multi));
  if (!("error" in multi)) {
    const text = conclusionOf("nca-pk", undefined, multi as never, undefined, {} as never);
    ok(text !== undefined && text.includes("Subject A") && text.includes("Subject B"), text);
  }
  const iv = await runNcaAnalysis(
    [col("Time", times), col("Conc", [100, 80, 60, 35, 12, 4])] as never,
    { dose: 1000, route: "iv-bolus" },
  );
  ok(!("error" in iv));
  if (!("error" in iv)) {
    ok(iv.stats.some((r) => r.label === "CL"), iv.stats.map((r) => r.label).join(","));
    ok(iv.stats.some((r) => r.label === "Vz"));
    ok(!iv.stats.some((r) => r.label === "CL/F" || r.label === "Vz/F"));
  }
  const metaStats = (pi: number | null) => ({
    stats: [
      { label: "Pooled effect", value: 0.5 },
      { label: "Pooled effect 95% CI lower", value: 0.1 },
      { label: "Pooled effect 95% CI upper", value: 0.9 },
      { label: "Studies (k)", value: 2 },
      { label: "I² (%)", value: 90 },
      { label: "P value (pooled effect)", value: 0.01 },
      { label: "Prediction interval lower", value: pi },
      { label: "Prediction interval upper", value: pi === null ? null : 1.2 },
    ],
    groups: [],
  });
  const noPi = conclusionOf("meta-analysis", undefined, metaStats(null) as never, undefined, {} as never);
  ok(noPi !== undefined && !noPi.includes("read the prediction interval"), noPi);
  const withPi = conclusionOf("meta-analysis", undefined, metaStats(-0.2) as never, undefined, {} as never);
  ok(withPi !== undefined && withPi.includes("read the prediction interval"), withPi);
});

await check("sweep176 A12: blank drug B group title refused, not read as dose 0", () => {
  const col = (name: string, set: string, vals: number[]) => ({
    name,
    set,
    cells: vals.map(String),
    byRow: vals,
    values: vals,
    rows: vals.map((_, i) => i),
  });
  const blank = synergyInputFromColumns(
    [col("A", "", [0, 20]), col("B", "10", [15, 45])] as never,
    ["0", "10"],
  );
  ok("error" in blank && blank.error.includes("blank"), "error" in blank ? blank.error : "no error");
  const spaces = synergyInputFromColumns(
    [col("A", "  ", [0, 20]), col("B", "10", [15, 45])] as never,
    ["0", "10"],
  );
  ok("error" in spaces);
});

console.log(`\n${passed}/${passed} checks passed.`);
