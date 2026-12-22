/// <reference types="node" />
// Round 16 Lane A pins (graphs/export): seed Low#319 multi-strand spaghetti
// (PR153 r4938033386) — provable wide subcase fixed here (replicate =
// column identity, blank cell = that strand's missing entry); the
// single-column long-format assignment stays undecided (PIN-STILL) and is
// CANCEL-recommended (the single-strand fix merged with sweep 132 M2).
// Plus the derived remainder PR154 drawing rows Low#320–#325/#327,
// re-verified on current main (all already fixed there via #228/staging —
// pinned as controls, not re-fixed), and adversarial probes (hostile
// numerics, duplicate X/column names, huge counts, legacy options).
// Standalone: node --import tsx tests/plane16/a.ts
// FIX checks fail on base, PASS on head; CONTROL/PIN-STILL pass on both.
// Runs under `npm test` via test:plane16.
import { readFileSync } from "node:fs";
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readTable } from "../../src/lib/dataset";
import type { GraphOptions, TableData } from "../../src/store/types";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { moveGuide, objectsInMarquee } from "../../src/lib/layout-objects";

let passed = 0;
let failed = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
type Trace = Record<string, any>;

const spaghetti = (data: TableData, opts: Partial<GraphOptions> = {}) => {
  const options = { ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" as const, ...opts };
  const ds = readTable(data);
  return GRAPHS["xy-scatter"].build(ds.columns, options, paintOf(options, 2), ds.titles);
};
const lines = (fig: { data: unknown }, name = "A") =>
  (fig.data as Trace[]).find((t) => t.name === name && t.mode === "lines")!;

const wideGap: TableData = {
  columns: ["Title", "X", "A:Y1", "A:Y2"],
  rows: [
    [null, "1", "10", "100"],
    [null, "2", "", "200"],
    [null, "3", "30", "300"],
    [null, "4", "", "400"],
  ],
  groups: 1,
  replicates: 2,
} as TableData;

// ── Low#319 multi-strand, wide (provable) subcase ──
check("Low319 wide FIX: strands key by replicate column, blank breaks its strand", () => {
  const l = lines(spaghetti(wideGap));
  deepStrictEqual(l.x, [1, 2, 3, null, 1, 2, 3, 4]);
  deepStrictEqual(l.y, [10, null, 30, null, 100, 200, 300, 400], "Y2 values must not join Y1's strand across its blanks");
  strictEqual(l.connectgaps, undefined, "no trace-level connectgaps: it would join strand separators");
});
check("Low319 wide FIX: connectGaps joins within strands, separators still break them", () => {
  const l = lines(spaghetti(wideGap, { connectGaps: true }));
  deepStrictEqual(l.x, [1, 3, null, 1, 2, 3, 4]);
  deepStrictEqual(l.y, [10, 30, null, 100, 200, 300, 400]);
});
check("Low319 wide FIX: all-blank row gaps every strand at that X", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [[null, "1", "10", "100"], [null, "2", "", ""], [null, "3", "30", "300"]],
    groups: 1, replicates: 2,
  } as TableData));
  deepStrictEqual(l.y, [10, null, 30, null, 100, null, 300]);
});
check("Low319 wide FIX: all-blank column is no strand (no separator artifact)", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [[null, "1", "10", ""], [null, "2", "", ""], [null, "3", "30", ""]],
    groups: 1, replicates: 2,
  } as TableData));
  deepStrictEqual(l.x, [1, 2, 3]);
  deepStrictEqual(l.y, [10, null, 30]);
});
check("Low319 wide FIX: duplicate X rows gap their own column's strand", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [[null, "1", "10", "100"], [null, "1", "", "200"], [null, "2", "30", ""]],
    groups: 1, replicates: 2,
  } as TableData));
  deepStrictEqual(l.y, [10, 30, null, 100, 200], "blank beside the strand's valued duplicate X is no gap (sweep 133)");
});
check("Low319 CONTROL: gap-free wide spaghetti is unchanged", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [[null, "1", "10", "100"], [null, "2", "20", "200"], [null, "3", "30", "300"]],
    groups: 1, replicates: 2,
  } as TableData));
  deepStrictEqual(l.x, [1, 2, 3, null, 1, 2, 3]);
  deepStrictEqual(l.y, [10, 20, 30, null, 100, 200, 300]);
});
check("Low319 CONTROL: markers keep every paired point, table order", () => {
  const m = (spaghetti(wideGap).data as Trace[]).find((t) => t.name === "A" && t.mode === "markers")!;
  deepStrictEqual(m.x, [1, 1, 2, 3, 3, 4]);
  deepStrictEqual(m.y, [10, 100, 200, 30, 300, 400]);
});
check("Low319 PIN-STILL: long-format multi-strand assignment undecided, unchanged", () => {
  // One column, several rows per X: a blank row's occurrence slot is not
  // in the data (missing replicate-1 vs spacer row), so paired-points
  // occurrence strands stay and connectGaps must not join separators.
  const l = lines(spaghetti({
    columns: ["Title", "X", "A"],
    rows: [[null, "1", "10"], [null, "1", "20"], [null, "2", ""], [null, "2", "22"], [null, "3", "30"], [null, "3", "32"]],
  } as TableData, { connectGaps: true }));
  deepStrictEqual(l.y, [10, 22, 30, null, 20, 32], "occurrence strands over present points, as before");
  strictEqual(l.connectgaps, undefined);
});

// ── Adversarial probes (hostile / caps / legacy) ──
check("ADV hostile numerics: NaN/Infinity cells never reach the trace", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y2"],
    rows: [[null, "NaN", "1", "2"], [null, "Infinity", "3", "4"], [null, "1", "NaN", "6"], [null, "2", "7", ""], [null, "", "9", "9"], [null, "3", "8", "10"]],
    groups: 1, replicates: 2,
  } as TableData));
  ok(l.x.every((v: any) => v === null || Number.isFinite(v)), "finite x");
  ok(l.y.every((v: any) => v === null || Number.isFinite(v)), "finite y");
  deepStrictEqual(l.y, [7, 8, null, 6, null, 10]);
});
check("ADV huge wide: 60k rows build without throw, no NaN, one separator", () => {
  const rows: (string | null)[][] = [];
  for (let i = 0; i < 60000; i++) rows.push([null, String(i % 1000), i % 7 === 0 ? "" : String(i), String(i * 2)]);
  const l = lines(spaghetti({ columns: ["Title", "X", "A:Y1", "A:Y2"], rows, groups: 1, replicates: 2 } as TableData));
  ok(l.y.every((v: any) => v === null || Number.isFinite(v)));
  strictEqual(l.x.length, l.y.length, "x/y stay aligned");
  ok(l.y.includes(null), "blank cells still break strands at scale");
  ok(l.x.length > 100000, `trace length ${l.x.length}`);
});
check("ADV duplicate column names: occurrence fallback, no crash", () => {
  const l = lines(spaghetti({
    columns: ["Title", "X", "A:Y1", "A:Y1"],
    rows: [[null, "1", "10", "100"], [null, "2", "", "200"]],
    groups: 1, replicates: 2,
  } as TableData));
  deepStrictEqual(l.y, [10, 200, null, 100], "occurrence strands over present points");
});
check("ADV legacy stored options (JSON round-trip) still build spaghetti", () => {
  const stored = JSON.parse(JSON.stringify({ ...newGraphOptions("xy-scatter"), xyStyle: "spaghetti" }));
  const ds = readTable({ columns: ["Title", "X", "A"], rows: [[null, "1", "10"], [null, "2", "20"]] } as TableData);
  const fig = GRAPHS["xy-scatter"].build(ds.columns, stored, paintOf(stored, 2), ds.titles);
  deepStrictEqual(lines(fig).y, [10, 20]);
});

// ── PR154 drawing rows Low#320–#325/#327: already fixed on main (controls) ──
check("Low324 CONTROL: moveGuide from the drag-start base preserves crossed guides", () => {
  // Dragging the 50 guide to 120 from the starting set keeps the 100 guide.
  deepStrictEqual(moveGuide({ x: [50, 100], y: [] }, "x", 50, 120), { x: [100, 120], y: [] });
  deepStrictEqual(moveGuide({ x: [50, 100], y: [] }, "x", 50, 100), { x: [100], y: [] });
});
check("Low323 CONTROL: objectsInMarquee hits the overlapped member", () => {
  const objs = [
    { id: "a", kind: "rect", x: 0, y: 0, width: 50, height: 50, groupId: "g" },
    { id: "b", kind: "rect", x: 500, y: 500, width: 50, height: 50, groupId: "g" },
  ] as never[];
  deepStrictEqual(objectsInMarquee(objs, { x: 10, y: 10, width: 20, height: 20 }), ["a"]);
});
check("Low320/321/322/323/325/327 CONTROL: component contracts on main", () => {
  const s = src("components/drawing-objects.tsx");
  ok(s.includes("key={`${value}:${epoch}`}"), "Low320: field re-keys by commit epoch after normalization");
  ok(s.includes("normalizeRotationDeg(o.rotation)"), "Low321: resize rotates the delta into local axes");
  ok(s.includes('if (constrainedAxis === "x") adjustY = 0') && s.includes('if (constrainedAxis === "y") adjustX = 0'), "Low322: snap suppressed on the constrained axis");
  ok(s.includes("objects.filter((x) => x.groupId === o.groupId)"), "Low323: marquee expands hits to whole groups");
  ok(s.includes("!aliveRef.current || nodeIdRef.current !== node.id"), "Low325: late paste aborts after unmount/sheet switch");
  // Sweep 161: paste and cut both capture the tab at start and
  // abort at resolve on a tab change; alive setup resets true.
  ok(s.split("const tabIdAtStart = activeTabIdRef.current;").length - 1 === 2, "sweep161: paste+cut capture tab at start");
  ok(s.split("if (activeTabIdRef.current !== tabIdAtStart) return;").length - 1 === 2, "sweep161: paste+cut abort on tab change");
  ok(s.includes("aliveRef.current = true;"), "sweep161: aliveRef setup resets true");
  ok(s.includes("e.currentTarget.focus();"), "Low327: pointer-down focuses the object before the drag");
});

console.log(`\n${passed} passed / ${failed} failed`);
process.exit(failed ? 1 : 0);
