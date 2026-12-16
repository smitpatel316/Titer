/// <reference types="node" />
// Round 17 Lane A pins (graphs/export OPEN cluster re-verification +
// adversarial round). Seeds: the graphs/export rows still OPEN in
// addendum 7 (Low#272/Low#273 conflict-flagged; #242 claimed sweep-129
// fixed them, #263/#248 flagged the conflict) — re-verified on current
// main (31fd7ca8) below as CONTROLs: createThumbnailCache chains a
// fresh load behind a pending render whose refs moved (Low#272) and
// revokes replaced/evicted/disposed URLs, late loads included
// (Low#273). Verdict: already fixed on main, no re-fix.
// The remaining OPEN graphs rows (55 in this ownership) were each
// re-verified against current main and are already fixed there by
// sweeps 128/129/131 and merged lanes (evidence in the PR body); the
// cluster is exhausted, so this lane ran the adversarial hunt instead.
// Three real defects found and fixed here, all in the hidden-axis /
// hostile-options family the earlier tick fixes (Low#216/#293) opened:
// a hidden axis's scale bar still drew, a relocated axis title still
// drew on a hidden axis, and a script-built axis break without ranges
// (or with a segment count other than 2/3) threw on the draw path.
// Standalone: node --import tsx tests/plane17/a.ts
// FIX checks fail on base, PASS on head; CONTROL checks pass on both.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { type GraphFigure } from "../../src/views/graphs";
import { DEFAULT_GRAPH_OPTIONS as OPTIONS } from "../../src/store/types";
import {
  applyAdditionalTicks,
  applyAxisVisibility,
  applyMinorTicks,
  applyScaleBars,
  exportShapeCount,
} from "../../src/views/graphs/plot-helpers";
import { applyAxisBreaks, resolveAxisBreak, sanitizeAxisBreak } from "../../src/views/graphs/axis-breaks";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { heatmapTraceOptions } from "../../src/views/graphs/heatmap";
import { createThumbnailCache } from "../../src/lib/navigator-zoom";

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
type Trace = Record<string, any>;
const opts = (o: Record<string, unknown> = {}) => ({ ...(OPTIONS as any), ...o }) as any;
const figOf = (layout: Record<string, unknown>, data: Trace[] = [{ type: "scatter", x: [0, 10], y: [0, 10] }]) =>
  ({ data, layout }) as unknown as GraphFigure;
const layoutOf = (f: GraphFigure) => f.layout as Record<string, any>;
const RANGES = { xaxis: { range: [0, 10] }, yaxis: { range: [0, 10] }, yaxis2: { range: [0, 100] } };

// ── FIX 1: a hidden axis's scale bar draws its bar and label anyway ──
for (const [name, o, horiz] of [
  ["X", { xHidden: true, xScaleBar: { length: 2 } }, false],
  ["Y", { yHidden: true, yScaleBar: { length: 2 } }, false],
  ["right Y", { y2Hidden: true, y2ScaleBar: { length: 2 } }, false],
  ["horizontal (logical Y hides physical X)", { yHidden: true, yScaleBar: { length: 2 } }, true],
] as const) {
  await check(`FIX hidden ${name} axis scale bar is not drawn`, () => {
    const f = figOf(structuredClone(RANGES));
    applyAxisVisibility(f, opts(o), horiz);
    applyScaleBars(f, opts(o), horiz);
    strictEqual(layoutOf(f).shapes, undefined, "no bar shapes on a hidden axis");
    strictEqual(layoutOf(f).annotations, undefined, "no bar label on a hidden axis");
  });
}

// ── FIX 2: a relocated axis title resurrects on a hidden axis ───────
// The frame pass runs before the visibility reapply in the full
// builder and the graph view; visibility clears axis.title but the
// placement already replaced it with a named annotation.
await check("FIX relocated Y title is not placed on a hidden Y axis", () => {
  const f = figOf({ xaxis: {}, yaxis: { title: { text: "My Y" }, range: [0, 10] }, margin: { l: 60, r: 16, b: 16, t: 16 } });
  const o = opts({ yHidden: true, yTitleLocation: 0, width: 600, height: 400 });
  applyAxisFrame(f, o, {});
  applyAxisVisibility(f, o);
  const anns = layoutOf(f).annotations ?? [];
  ok(!anns.some((a: any) => a.name === "y-title"), `no y-title annotation: ${JSON.stringify(anns)}`);
});
await check("FIX relocated title is not placed on a hidden axis (horizontal)", () => {
  const f = figOf({ xaxis: { title: { text: "My X" }, range: [0, 10] }, yaxis: {}, margin: { l: 60, r: 16, b: 16, t: 16 } });
  const o = opts({ yHidden: true, yTitleLocation: 0, width: 600, height: 400 });
  applyAxisFrame(f, o, { horizontal: true });
  applyAxisVisibility(f, o, true);
  const anns = layoutOf(f).annotations ?? [];
  ok(!anns.some((a: any) => a.name === "x-title"), `no x-title annotation: ${JSON.stringify(anns)}`);
});

// ── FIX 3: script-built breaks bypassing the sanitizers ─────────────
// File/MCP breaks are sanitized (sanitizeAxisBreak); a script-built
// options object reaches resolveAxisBreak raw: no ranges list threw,
// NaN/5 segments threw or drew a nonsense break.
await check("FIX break without ranges settles instead of throwing", () => {
  const f = figOf({ xaxis: { range: [0, 20] }, yaxis: { range: [0, 10] } }, [
    { type: "scatter", mode: "lines+markers", x: [1, 9, 15], y: [1, 2, 3] },
  ]);
  applyAxisBreaks(f, opts({ xBreak: { segments: 2, style: "|", gapPercent: 10 } }), false);
  ok((layoutOf(f).shapes ?? []).length > 0, "an auto break draws from the axis limits");
  deepStrictEqual(layoutOf(f).xaxis.range, [0, 1]);
});
await check("FIX break with segments=5 draws no break (and does not throw)", () => {
  const f = figOf({ xaxis: { range: [0, 20] }, yaxis: { range: [0, 10] } }, [
    { type: "scatter", mode: "lines+markers", x: [1, 9, 15], y: [1, 2, 3] },
  ]);
  applyAxisBreaks(f, opts({ xBreak: { segments: 5, style: "|", gapPercent: 10, ranges: [] } }), false);
  deepStrictEqual((f.data[0] as Trace).x, [1, 9, 15]);
  deepStrictEqual(layoutOf(f).xaxis.range, [0, 20]);
});
await check("FIX resolveAxisBreak returns null for NaN segments (no throw)", () => {
  strictEqual(
    resolveAxisBreak({ segments: NaN, style: "|", gapPercent: 10, ranges: [{}, {}] } as any, 0, 20, undefined, 1, 15),
    null,
  );
  strictEqual(resolveAxisBreak(undefined as any, 0, 20, undefined, 1, 15), null);
});

// ── CONTROLs: visible counterparts and already-fixed neighbours ─────
await check("CONTROL visible scale bars still draw (x, y2 anchored to y2)", () => {
  const fx = figOf(structuredClone(RANGES));
  applyScaleBars(fx, opts({ xScaleBar: { length: 2 } }));
  strictEqual(layoutOf(fx).shapes.length, 3);
  strictEqual(layoutOf(fx).annotations.length, 1);
  const fy2 = figOf(structuredClone(RANGES));
  applyScaleBars(fy2, opts({ y2ScaleBar: { length: 20 } }));
  ok(layoutOf(fy2).shapes.every((s: any) => s.yref === "y2"), "Low#225: right-axis bar anchors to y2");
});
await check("CONTROL visible relocated Y title still places (Low#286 identity)", () => {
  const f = figOf({ xaxis: {}, yaxis: { title: { text: "My Y" }, range: [0, 10] }, margin: { l: 60, r: 16, b: 16, t: 16 } });
  applyAxisFrame(f, opts({ yTitleLocation: 0, width: 600, height: 400 }), {});
  const anns = layoutOf(f).annotations ?? [];
  strictEqual(anns.length, 1);
  strictEqual(anns[0].name, "y-title");
  strictEqual(anns[0].text, "My Y");
  strictEqual(layoutOf(f).yaxis.title, undefined);
});
await check("CONTROL sanitized break still draws", () => {
  const f = figOf({ xaxis: { range: [0, 20] }, yaxis: { range: [0, 10] } }, [
    { type: "scatter", mode: "lines+markers", x: [1, 9, 15], y: [1, 2, 3] },
  ]);
  const brk = sanitizeAxisBreak({ segments: 2, ranges: [{ max: 8 }, { min: 12 }] });
  applyAxisBreaks(f, opts({ xBreak: brk }), false);
  ok((layoutOf(f).shapes ?? []).length > 0);
  deepStrictEqual(layoutOf(f).xaxis.range, [0, 1]);
});
await check("CONTROL hidden-axis minor ticks stay suppressed (Low#293)", () => {
  const f = figOf({ xaxis: { range: [0, 10], dtick: 2, type: "linear" }, yaxis: {} }, [
    { type: "scatter", x: [0, 10], y: [0, 1] },
  ]);
  const o = opts({ xHidden: true, xShowMinorTicks: true, gridX: "none" });
  applyAxisVisibility(f, o);
  applyAdditionalTicks(f, o);
  applyMinorTicks(f, o);
  strictEqual(layoutOf(f).xaxis.minor.ticks, "");
});
await check("CONTROL hidden-axis additional ticks draw no marks (Low#216)", () => {
  const f = figOf({ xaxis: { range: [0, 10], type: "linear" }, yaxis: {} });
  const o = opts({ xHidden: true, xTicks: [3, 7] });
  applyAxisVisibility(f, o);
  applyAdditionalTicks(f, o);
  strictEqual(layoutOf(f).xaxis.ticks, "");
  strictEqual(layoutOf(f).xaxis.showticklabels, false);
});
await check("CONTROL tiny-scale log ticks survive the duplicate tolerance (Low#222)", () => {
  const f = figOf({ xaxis: { type: "log", tickmode: "array", tickvals: [1e-12, 1e-9], ticktext: ["1e-12", "1e-9"] }, yaxis: {} });
  applyAdditionalTicks(f, opts({ xTicks: [5e-11] }));
  ok((layoutOf(f).xaxis.tickvals as number[]).includes(5e-11), JSON.stringify(layoutOf(f).xaxis.tickvals));
});
await check("CONTROL lone heatmap colour limit resolves its pair (Low#217)", () => {
  deepStrictEqual(heatmapTraceOptions(opts({ heatmapZMin: 0 }), { min: 1, max: 2 }), { zmin: 0, zmax: 2 });
  deepStrictEqual(heatmapTraceOptions(opts({ heatmapZMin: 5 }), { min: 1, max: 2 }), {}, "a lone limit past the data drops");
});
await check("CONTROL legend-hidden series excluded from the export shape count (Low#169)", () => {
  strictEqual(exportShapeCount([{ visible: "legendonly", x: [1, 2, 3], y: [1, 2, 3] }]), 0);
  strictEqual(exportShapeCount([{ visible: true, x: [1, 2, 3], y: [1, 2, 3] }]), 3);
});
await check("CONTROL origin lines draw as data references on a hidden axis (kept)", () => {
  const f = figOf(structuredClone(RANGES));
  applyAxisFrame(f, opts({ xOrigin: 5, xHidden: true }), {});
  strictEqual((layoutOf(f).shapes ?? []).length, 1, "an origin line marks a data value, like a reference line");
});

// ── Low#272/Low#273 (seeded conflict): verdict already-fixed ────────
const deferred = <T,>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};
const flush = () => new Promise((r) => setTimeout(r, 0));

await check("CONTROL Low272: pending render is not shared across changed refs", async () => {
  const loads: ReturnType<typeof deferred<string>>[] = [];
  const cache = createThumbnailCache(() => {
    const d = deferred<string>();
    loads.push(d);
    return d.promise;
  }, () => {});
  const v1 = { v: 1 };
  const v2 = { v: 2 };
  const p1 = cache.get("g", [v1]);
  const p2 = cache.get("g", [v2]);
  ok(p2 !== p1, "changed refs must not return the stale pending promise");
  strictEqual(loads.length, 1, "the fresh load chains behind the pending one");
  loads[0].resolve("blob:v1");
  strictEqual(await p1, "blob:v1");
  await flush();
  strictEqual(loads.length, 2, "the chained request loads the new version");
  loads[1].resolve("blob:v2");
  strictEqual(await p2, "blob:v2", "the second consumer gets its own version, never the old PNG");
  strictEqual(await cache.get("g", [v2]), "blob:v2");
  strictEqual(loads.length, 2, "cached after the fresh load");
});
await check("CONTROL Low273: replaced, evicted and late URLs are revoked", async () => {
  const revoked: string[] = [];
  let n = 0;
  const cache = createThumbnailCache(async () => `blob:${++n}`, (u) => revoked.push(u));
  const v1 = { v: 1 };
  const v2 = { v: 2 };
  strictEqual(await cache.get("g", [v1]), "blob:1");
  strictEqual(await cache.get("g", [v2]), "blob:2");
  deepStrictEqual(revoked, ["blob:1"], "the replaced URL is revoked exactly once");
  strictEqual(cache.evict("g"), true);
  deepStrictEqual(revoked, ["blob:1", "blob:2"], "evict revokes the cached URL");
  // A load landing after dispose is revoked as it lands, never handed out.
  const d = deferred<string>();
  const late = createThumbnailCache(() => d.promise, (u) => revoked.push(u));
  const pending = late.get("g", [v1]);
  const settled = pending.then(() => "resolved", () => "rejected");
  late.dispose();
  d.resolve("blob:late");
  strictEqual(await settled, "rejected");
  ok(revoked.includes("blob:late"), "the late URL is revoked after teardown");
  strictEqual(late.size, 0);
});

console.log(`\nplane17/a: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
