/// <reference types="node" />
// Post-2.23.0 wiring: meta-analysis + NCA as first-class analyses
// (registry, wizard options, params round-trip), graph a11y summary
// mounted in GraphView, E2E retry policy pinned in gate-speedup.ts.
// Run: node --import tsx tests/meta-nca-wiring.ts
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ANALYSES } from "../src/stats/index";
import { analysisOptions } from "../src/views/analyses/index";
import { WIZARDS } from "../src/views/analyses/wizards";
import { answersFromParams } from "../src/views/analyses/wizards/params-to-answers";
import type { Column } from "../src/lib/dataset";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) =>
  Promise.resolve(fn()).then(() => { passed++; console.log(`ok   ${name}`); });

const col = (name: string, vals: (number | null)[]): Column => ({
  name,
  cells: vals.map((v) => (v == null ? null : String(v))),
  byRow: vals,
  values: vals.filter((v): v is number => v != null),
  rows: vals.map((_, i) => i).filter((i) => vals[i] != null),
});

await check("meta-analysis registered, offered on column tables, wizard + answers round-trip", async () => {
  ok(ANALYSES["meta-analysis"]);
  ok(analysisOptions("column").some((o) => o.value === "meta-analysis"));
  ok(WIZARDS["meta-analysis"]);
  const ds = { titles: [], columns: [], numeric: [], sets: [] } as never;
  const answers = answersFromParams("meta-analysis", { sets: ["Effect", "SE"], method: "dl" }, ds, "column");
  strictEqual(answers?.method, "dl");
  const r = await ANALYSES["meta-analysis"].run(
    [col("Effect", [-0.5, -0.8, -0.2]), col("SE", [0.2, 0.3, 0.25])],
    { method: "fixed" },
    ["Alpha", "Beta", "Gamma"],
  );
  ok(!("error" in r));
  if (!("error" in r)) {
    const pooled = r.stats.find((s) => s.label === "Pooled effect")?.value ?? NaN;
    ok(Math.abs(pooled - -0.481) < 0.01, `pooled ${pooled}`);
    ok(r.stats.some((s) => s.label === "Alpha: weight (%)"));
    strictEqual(r.testType, "meta-analysis");
  }
  const blank = await ANALYSES["meta-analysis"].run(
    [col("Effect", [-0.5, null]), col("SE", [0.2, 0.3])], {}, ["A", "B"]);
  ok("error" in blank && blank.error.includes("B"));
});

await check("nca-pk registered, offered on XY tables, wizard + answers round-trip", async () => {
  ok(ANALYSES["nca-pk"]);
  ok(analysisOptions("xy").some((o) => o.value === "nca-pk"));
  ok(WIZARDS["nca-pk"]);
  const ds = { titles: [], columns: [], numeric: [], sets: [] } as never;
  const answers = answersFromParams("nca-pk", { dose: 100, route: "iv-bolus", aucMethod: "linear" }, ds, "xy");
  strictEqual(answers?.dose, 100);
  const r = await ANALYSES["nca-pk"].run(
    [col("Time", [0, 1, 2, 4, 8, 12]), col("Conc", [0, 10, 8, 5, 2, 0.8])],
    { dose: 100 },
    [],
  );
  ok(!("error" in r));
  if (!("error" in r)) {
    strictEqual(r.stats.find((s) => s.label === "Cmax")?.value, 10);
    strictEqual(r.stats.find((s) => s.label === "Tmax")?.value, 1);
    ok((r.stats.find((s) => s.label === "CL/F")?.value ?? 0) > 0);
    ok((r.stats.find((s) => s.label === "Half-life")?.value ?? 0) > 0);
  }
});

await check("graph a11y summary is mounted in GraphView", () => {
  const src = readFileSync(new URL("../src/views/graphs/graph-view.tsx", import.meta.url), "utf8");
  ok(src.includes("<GraphA11ySummary"));
});

console.log(`meta-nca-wiring: ${passed} checks passed`);
