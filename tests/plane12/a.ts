/// <reference types="node" />
// Lane A (plane12) pins — stats/numeric correctness:
//  Med#47 result cache bounded by retained output size (estimateOutcomeSize)
//  Med#50 segmental AICc counts the estimated breakpoint (profiled param)
//  Med#52 achieved confidence level surfaced when R cannot reach 95%
//  Med#65 KDE binning precision guard at 1e16-scale coordinates
//  Low#189 Sidak corrections preserve tiny positive P values
//  Low#123 normalize mean-of-controls at MAX_VALUE magnitudes
//  Med#62 competing-risks oracle numbers (already-fixed regression pin)
// Run: node --import tsx tests/plane12/a.ts
import { ok, strictEqual } from "node:assert/strict";
import { fileURLToPath } from "node:url";
// Boot webR from the local dist (as tests/reference.ts does) before the
// stats barrel's lazy engine notices; importing the barrel alone leaves
// the default "/webr/" base to crash asynchronously mid-pin.
const { startR } = await import("../../src/stats/webr");
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
const { estimateOutcomeSize, RESULT_CACHE_SIZE_CAP } = await import("../../src/stats/index");
import { aiccComparisonTable, compareModelsRCode } from "../../src/stats/xy/nonlinear-global";
import { modelSpec } from "../../src/stats/xy/nonlinear-models";
import { aicc } from "../../src/stats/xy/nonlinear-helpers";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import { adjustPValues } from "../../src/stats/column/base";
import { kdeOnGrid } from "../../src/lib/kde";
import { cumulativeIncidenceAtLastEvent } from "../../src/lib/competing-risks-cif";
import { runNormalize } from "../../src/stats/xy/normalize";
import { readTable } from "../../src/lib/dataset";

let checks = 0;
const check = (cond: boolean, label: string) => {
  checks++;
  ok(cond, label);
};

// Med#47: retained-size estimate grows with array payload; budget caps it.
check(typeof estimateOutcomeSize === "function", "Med47 estimator exported");
const big = { stats: Array.from({ length: 100_000 }, (_, i) => ({ label: `s${i}`, value: i })) };
check(estimateOutcomeSize(big) >= 100_000, "Med47 big outcome sized by payload");
check(estimateOutcomeSize({ stats: [{ label: "t", value: 1 }] }) < 100, "Med47 small outcome sized small");
check(RESULT_CACHE_SIZE_CAP > 0, "Med47 size cap constant present");

// Med#50: segmental spec carries one profiled parameter; AICc paths count it.
const seg = modelSpec("segmental-linear");
strictEqual((seg as { profiled?: number }).profiled, 1, "Med50 segmental profiled=1");
checks++;
const ss = 12.5, n = 40;
const tbl = aiccComparisonTable([{ ss, n, p: seg.terms.length + (seg.profiled ?? 0) }]);
strictEqual(tbl[0].aicc, aicc(ss, n, 5), "Med50 table AICc uses k=terms+breakpoint+variance");
checks++;
const lin = modelSpec("line");
const code = compareModelsRCode([1, 2, 3, 4], [2, 4, 5, 9], seg, lin, undefined, null);
check(code.includes("aicc(ssA,n,5)"), "Med50 pairwise R AICc k counts breakpoint");
check(code.includes("aicc(ssB,n,3)"), "Med50 pairwise R AICc k for linear unchanged");

// Med#52: achieved level extracted in R code and surfaced only when < 0.95.
const groups = [
  { name: "A", values: [1, 2, 3], n: 3 },
  { name: "B", values: [4, 5, 9], n: 3 },
] as never;
const rc = compareTwoGroupsSpec.rCode!(groups, { gaussian: false } as never);
check(rc.includes('attr(w$conf.int,"conf.level")'), "Med52 rCode extracts achieved level");
const rowsLow = compareTwoGroupsSpec.rows!(
  { W: 0, p: 0.1, mdn: -3, hl: -3, hlLo: -8, hlHi: -0.5, al: 0.8 } as never,
  groups,
  { gaussian: false } as never,
);
check(rowsLow.some((r) => r.label.startsWith("Achieved confidence level") && r.value === 0.8), "Med52 achieved row when al<0.95");
const rowsFull = compareTwoGroupsSpec.rows!(
  { W: 0, p: 0.1, mdn: -3, hl: -3, hlLo: -8, hlHi: -0.5, al: 0.95 } as never,
  groups,
  { gaussian: false } as never,
);
check(!rowsFull.some((r) => r.label.startsWith("Achieved")), "Med52 no achieved row at 0.95 (ordinary unchanged)");

// Med#65: binned KDE (n>256) at 1e16 matches the exact sum within tolerance.
{
  const base = 1e16;
  const values = Array.from({ length: 400 }, (_, i) => base + 2 * (i % 20) - 20);
  const h = 4;
  const grid = Array.from({ length: 41 }, (_, i) => base - 20 + i);
  const got = kdeOnGrid(values, h, grid);
  const norm = 1 / (values.length * Math.SQRT2 * Math.sqrt(Math.PI)) / h;
  let worst = 0;
  grid.forEach((at, gi) => {
    let s = 0;
    for (const v of values) {
      const u = (at - v) / h;
      s += Math.exp(-0.5 * u * u);
    }
    const exact = norm * s;
    worst = Math.max(worst, Math.abs(got[gi] - exact) / Math.max(exact, 1e-12));
  });
  check(worst < 0.01, `Med65 binned KDE at 1e16 within 1% of exact (worst ${worst})`);
}

// Low#189: 1-(1-p)^m must not round tiny p to 0.
{
  const p = 1e-17;
  const adj = adjustPValues([p, 0.5], "sidak");
  check(adj[0] != null && adj[0] > 0 && Math.abs(adj[0]! - 2e-17) / 2e-17 < 0.01, `Low189 sidak preserves tiny p (${adj[0]})`);
  const holm = adjustPValues([p, 0.5], "holm-sidak");
  check(holm[0] != null && holm[0] > 0, `Low189 holm-sidak preserves tiny p (${holm[0]})`);
  const ordinary = adjustPValues([0.05, 0.5], "sidak");
  check(Math.abs(ordinary[0]! - (1 - 0.95 ** 2)) < 1e-12, "Low189 ordinary sidak unchanged");
}

// Low#123: mean of controls at MAX_VALUE scale stays finite through normalize.
{
  const ds = readTable({
    columns: ["", "Y", "C"],
    rows: [
      ["a", "1.7e308", "1.7e308"],
      ["b", "1.7e308", "1.7e308"],
      ["c", "1.7e308", "1.7e308"],
    ],
  });
  const out = await runNormalize(ds.columns, { normalizeMethod: "percent-of-mean-controls", ys: ["Y"], controls: ["C"] }, ds.titles);
  check(!("error" in out), "Low123 normalize runs");
  if (!("error" in out)) {
    const norm = (out as { normalized?: { reference: number; rows: { normalized: number | null }[] }[] }).normalized ?? [];
    const ref = norm[0]?.reference;
    const vals = norm.flatMap((c) => c.rows.map((r) => r.normalized));
    check(ref === 1.7e308 && Number.isFinite(ref), `Low123 control mean finite (ref=${ref})`);
    check(vals.length === 3 && vals.every((v) => v != null && Number.isFinite(v) && Math.abs(v - 100) < 1e-6), `Low123 percents finite ~100 (${vals})`);
  }
}

// Med#62 regression (already fixed by canonical CIF sweep): oracle values.
{
  const obs = [
    [1, 1], [2, 2], [3, 1], [4, 0], [5, 2], [6, 1], [7, 0], [8, 0],
  ].map(([t, status]) => ({ t: t!, status: status! }));
  const cif = cumulativeIncidenceAtLastEvent(obs);
  check(Math.abs((cif.get(1) ?? -1) - 0.40625) < 1e-12, "Med62 CIF1 oracle 0.40625");
  check(Math.abs((cif.get(2) ?? -1) - 0.28125) < 1e-12, "Med62 CIF2 oracle 0.28125");
}

console.log(`plane12/a: ${checks} checks passed`);
process.exit(0); // R/webr session would otherwise hold the event loop
