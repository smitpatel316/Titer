/// <reference types="node" />
// Round 20 Lane D pins (graphs/equiv remainder from #216, keyed by
// #216 row — Plane unreachable from this Mac, no seq mapping claimed).
// Standalone: node --import tsx tests/plane20/d.ts
// FIX checks fail on base (a5307ccc), PASS on head; CONTROLs pass on
// both. Behavioural where the fix lives in an exported unit
// (harness.ts); source-contract where the fix is inside a standalone
// equiv lane file (labelled per check — those files run their suites
// on import, so they cannot be imported here).
// Rows: Low#73 params compare exactly (FIX, behavioural),
// Low#211 inventory node identity (FIX source-contract + CONTROL
// mechanism), Low#77 workflow outcome independence (FIX
// source-contract), Low#74 export target identity + varied ids (FIX
// source-contract + CONTROL), Low#75 plotted counts via production
// builder (FIX source-contract + CONTROL builder), Low#78 seeded
// cache before edit (FIX source-contract), Low#64 frame provenance
// (CONTROL: production correct on base; row stays OPEN Atlas-owned —
// behavioural host pin belongs in tests/checks.ts, see PR body).
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { captureRoute, compareRoutes, firstDiff } from "../equiv/harness";
import { normalizeForCompare } from "../equiv/normalize";
import { buildElisaFixture } from "../equiv/fixture";
import { readTable } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";

let passed = 0;
let failed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(fileURLToPath(new URL(`../${rel}`, import.meta.url)), "utf8");

// ── Low#73: params subtrees compare exactly; fitted fields keep tol. ──
await check("Low73 FIX: params alpha 0.05 vs 0.05000000001 diverges at relTol 1e-9", () => {
  const diff = firstDiff({ params: { alpha: 0.05 } }, { params: { alpha: 0.05000000001 } }, "$", 1e-9);
  ok(diff !== null && diff.includes("params"), `expected a params diff, got ${diff}`);
});
await check("Low73 FIX: analysisParams nested values compare exactly", () => {
  const diff = firstDiff({ analysisParams: { bounds: [0, 1] } }, { analysisParams: { bounds: [0, 1.0000000001] } }, "$", 1e-9);
  ok(diff !== null, `expected a diff, got ${diff}`);
});
await check("Low73 FIX: compareRoutes reports a params-only divergence", async () => {
  const a = await captureRoute("a", async () => ({ params: { alpha: 0.05 }, fitted: 1 }));
  const b = await captureRoute("b", async () => ({ params: { alpha: 0.05000000001 }, fitted: 1 }));
  const cmp = compareRoutes("Low73 pin", { a, b });
  strictEqual(cmp.equivalent, false);
});
await check("Low73 CONTROL: fitted-field tolerance still forgives 1e-10", () => {
  strictEqual(firstDiff({ outcome: { estimate: 0.05 } }, { outcome: { estimate: 0.05000000001 } }, "$", 1e-9), null);
});

// ── Low#211: inventory carries each node's own id. ──
await check("Low211 FIX (source-contract): l4 inventory includes node id", () => {
  const l4 = src("equiv/l4-failures.ts");
  ok(l4.includes("id: node.id"), "inventory must include id: node.id");
  ok(l4.includes("Low#211"), "inventory comment must cite Low#211");
});
await check("Low211 CONTROL: normalized inventories with ids catch a wrong parent", () => {
  const right = normalizeForCompare([{ id: "table_aaaaaaaa", type: "table", parentId: null }, { id: "analysis_bbbbbbbb", type: "analysis", parentId: "table_aaaaaaaa" }]);
  const wrong = normalizeForCompare([{ id: "table_cccccccc", type: "table", parentId: null }, { id: "analysis_dddddddd", type: "analysis", parentId: "table_eeeeeeee" }]);
  ok(JSON.stringify(right) !== JSON.stringify(wrong), "wrong-parent inventory must diverge after normalization");
});

// ── Low#77: workflow route outcome is the host-returned value. ──
await check("Low77 FIX (source-contract): l1 records host-returned outcome for readBack", () => {
  const l1 = src("equiv/l1-4pl.ts");
  ok(l1.includes("recordOutcome?.(created.outcome)"), "host must record the returned outcome");
  ok(l1.includes("readBack(store, tableId, analysisId, returnedOutcome)"), "readBack must consume the returned outcome");
  ok(!l1.includes("readBack(store, tableId, analysisId, persisted"), "readBack must not consume the persisted cache");
});

// ── Low#74: export request identity + varied generated ids. ──
await check("Low74 FIX (source-contract): l6 asserts created-graph identity and full report record", () => {
  const l6 = src("equiv/l6-export.ts");
  ok(l6.includes("req.nodeId, first.graphId"), "request nodeId must equal the created graph id");
  ok(l6.includes("deepEqual(first.report.exports[0], { ...req"), "report export must deep-equal captured request + path");
  ok(l6.includes("buildViaWorkflow(11)"), "rerun must use differing id seeds");
});
await check("Low74 CONTROL: normalization washes differing 8-char graph ids equal", () => {
  deepStrictEqual(normalizeForCompare([{ nodeId: "graph_ab12cd34" }]), normalizeForCompare([{ nodeId: "graph_zz99yy88" }]));
});

// ── Low#75: counts through the production builder. ──
await check("Low75 CONTROL: production xy-scatter emits 20 coords, 18 drawable on log10", () => {
  const fx = buildElisaFixture({ includeExclusion: false });
  const options = { ...newGraphOptions("xy-scatter", fx.tableData.errorFormat), xScale: "log10" as const, xyStyle: "points+line" as const };
  const ds = readTable(fx.tableData);
  const names = ds.columns.map((c) => c.name);
  const fig = GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, names.length, names), ds.titles, ds.summary, "xy");
  let coords = 0;
  let drawable = 0;
  for (const t of fig.data as Array<{ x?: unknown[]; y?: unknown[] }>) {
    coords += t.x?.length ?? 0;
    for (const x of t.x ?? []) if (typeof x === "number" && x > 0) drawable++;
  }
  strictEqual(coords, 20);
  strictEqual(drawable, 18);
});
await check("Low75 FIX (source-contract): l3 derives counts via the production builder", () => {
  const l3 = src("equiv/l3-graph.ts");
  ok(l3.includes("GRAPHS[GRAPH_TYPE].build(dataset.columns"), "l3 must call the production builder");
  ok(l3.includes("drawable"), "l3 must distinguish drawable points");
  ok(!l3.includes("counts stored table rows"), "old cell-counting scope note must be gone");
});

// ── Low#78: seeded cache before the pending run. ──
await check("Low78 FIX (source-contract): l5 seeds cache before edit and asserts the clear", () => {
  const l5 = src("equiv/l5-stale.ts");
  ok(l5.includes("seeded cache exists before the edit"), "l5 must assert the seeded cache");
  ok(l5.includes("the edit clears the seeded cache immediately"), "l5 must assert the post-edit clear");
  ok(l5.includes("cachedAfterEditFp"), "l5 must surface the after-edit cache state");
});

// ── Low#64: production listener provenance (stays OPEN Atlas). ──
await check("Low64 CONTROL (source-contract): host listener rejects non-frame sources", () => {
  const view = src("../src/plugins/isolation-view.tsx");
  ok(view.includes("event.source !== frame.contentWindow"), "listener must reject other message sources");
});

console.log(`plane20/d: ${passed} passed / ${failed} failed`);
process.exitCode = failed > 0 ? 1 : 0;
