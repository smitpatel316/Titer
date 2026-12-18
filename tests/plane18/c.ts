/// <reference types="node" />
// Round 18 Lane C pins (graphs/export OPEN remainder from #216, keyed by
// #216 row — Plane unreachable from this Mac, no seq mapping claimed).
// Standalone: node --import tsx tests/plane18/c.ts
// FIX checks fail on base (31fd7ca8), PASS on head; CONTROLs pass on both.
// Rows: Low#99/Low#100 image-stamp truncation (FIX), Low#177 grayscale
// preset keeps hand colors (FIX), Low#208/Low#209 prism-write break
// warning overclaims (FIX), Low#54 TIFF conversion unchecked (FIX,
// source-contract: the canvas path has no DOM harness), Low#302 ceiling
// annotation assertion (FIX, source-contract on the stress pin itself),
// Low#185 dedupe namespaces + Low#266 plotted-set counting + Low#50/
// Low#51 linked-image (CONTROL: already fixed on main, swept 131 /
// linked-image hardening — verified by behaviour here).
import { ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stamped } from "../../src/lib/image-stamp";
import { applyBuiltInLayout, builtinLayoutById } from "../../src/lib/saved-layouts";
import { collectGraphsLayoutsNotWritten } from "../../src/lib/prism-write-report";
import { writePrism } from "../../src/lib/prism-write";
import { graphsShowingDataSet } from "../../src/lib/dataset-manager";
import { linkedImageMimeForBytes, resolveLinkedPath } from "../../src/lib/linked-image";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { propagateUnifyStyle } from "../../src/lib/graph-unify";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import type { GraphOptions, ProjectNode, TableData } from "../../src/store/types";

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
const throwsWith = (fn: () => unknown, re: RegExp) => {
  try {
    fn();
  } catch (err) {
    ok(re.test(err instanceof Error ? err.message : String(err)), String(err));
    return;
  }
  throw new Error(`expected throw matching ${re}`);
};
type Trace = Record<string, any>;
const asBytes = (xs: number[]) => new Uint8Array(xs) as Uint8Array<ArrayBuffer>;
const chunk = (type: string, data: number[]) => {
  const len = data.length;
  return [len >>> 24, (len >>> 16) & 255, (len >>> 8) & 255, len & 255, ...[...type].map((c) => c.charCodeAt(0)), ...data, 0, 0, 0, 0];
};
const SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const IHDR = chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0]);
const IEND = chunk("IEND", []);

// ── Low#99: a PNG truncated before IEND must not stamp ──
await check("Low99: PNG of signature+IHDR alone is refused", () => {
  throwsWith(() => stamped(asBytes([...SIG, ...IHDR]), "png", 300), /truncated|not a readable/);
});
await check("Low99: PNG ending at a chunk boundary before IEND is refused", () => {
  throwsWith(() => stamped(asBytes([...SIG, ...IHDR, ...chunk("tEXt", [65, 0, 66])]), "png", 300), /truncated/);
});
await check("Low99 CONTROL: PNG with a complete IEND stamps", async () => {
  const blob = stamped(asBytes([...SIG, ...IHDR, ...IEND]), "png", 300);
  strictEqual(blob.type, "image/png");
  ok(blob.size > 33 + 12, "stamped PNG carries pHYs+tEXt");
});

// ── Low#100: a JPEG without its terminal marker must not stamp ──
await check("Low100: SOI-only JPEG is refused", () => {
  throwsWith(() => stamped(asBytes([0xff, 0xd8]), "jpeg", 300), /truncated|not a readable/);
});
await check("Low100: JPEG truncated after APP segments (no EOI) is refused", () => {
  const app0 = [0xff, 0xe0, 0, 16, ...[... "JFIF"].map((c) => c.charCodeAt(0)), 0, 1, 1, 1, 0, 72, 0, 72, 0, 0];
  throwsWith(() => stamped(asBytes([0xff, 0xd8, ...app0]), "jpeg", 300), /truncated/);
});
await check("Low100 CONTROL: JPEG ending in EOI stamps", () => {
  const blob = stamped(asBytes([0xff, 0xd8, 0xff, 0xd9]), "jpeg", 300);
  strictEqual(blob.type, "image/jpeg");
});

// ── Low#177: the grayscale print preset must clear hand colors ──
const grayOpts = () =>
  ({
    series: { Y1: { color: "#ff0000", dash: "dash" } },
    points: { r1: { color: "#00ff00", size: 9 } },
  }) as unknown as GraphOptions;
await check("Low177: grayscale preset clears series+point colors, keeps other styles", () => {
  const layout = builtinLayoutById("builtin:grayscale-print")!;
  const out = applyBuiltInLayout(grayOpts(), layout) as Trace;
  const paint = paintOf(out as unknown as GraphOptions, 1);
  ok(paint.color("Y1", 0) !== "#ff0000", `series color survives: ${paint.color("Y1", 0)}`);
  strictEqual(out.series?.Y1?.color, undefined);
  strictEqual(out.series?.Y1?.dash, "dash", "non-color series style kept");
  strictEqual(out.points?.r1?.color, undefined);
  strictEqual(out.points?.r1?.size, 9, "non-color point style kept");
});
await check("Low177 CONTROL: publication preset keeps hand colors", () => {
  const layout = builtinLayoutById("builtin:publication")!;
  const out = applyBuiltInLayout(grayOpts(), layout) as Trace;
  strictEqual(out.series?.Y1?.color, "#ff0000");
});

// ── Low#185 CONTROL: graph/layout dedupe namespaces are separate ──
await check("Low185 CONTROL: graph saved-layout:A does not swallow saved layout A", () => {
  const out = collectGraphsLayoutsNotWritten({
    nodes: {
      "saved-layout:A": { id: "saved-layout:A", type: "graph", name: "Graph A" },
      t1: { id: "t1", type: "table", name: "T" },
    },
    rootOrder: ["t1", "saved-layout:A"],
    childOrder: { t1: [] },
    savedLayouts: [{ id: "A", name: "Layout A" }],
  });
  strictEqual(out.graphsNotWritten.join(","), "Graph A");
  strictEqual(out.savedLayoutsNotWritten.join(","), "Layout A");
});

// ── Low#208/Low#209: the .prism break warning must not overclaim ──
const mkProject = (data: TableData, name = "T"): ProjectFilePayload =>
  ({
    nodes: { t1: { id: "t1", type: "table", name, parentId: null, tableType: "column", data } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  }) as unknown as ProjectFilePayload;
await check("Low208: heading break is not counted as written; reported separately", async () => {
  const res = await writePrism(mkProject({ columns: ["a\nb", "A"], rows: [["r1", "1.5"]] }), "2.2.0");
  const msgs = res.report.issues.map((i) => i.message);
  ok(!msgs.some((m) => /with a line break/.test(m) && /written as-is/.test(m)), msgs.join(" | "));
  ok(msgs.some((m) => /row-title heading/.test(m)), msgs.join(" | "));
});
await check("Low209: break-only value is reported as reading back blank", async () => {
  const res = await writePrism(mkProject({ columns: ["Title", "A"], rows: [["r1", "\n"], ["r2", "x\ny"]] }), "2.2.0");
  const named = res.report.issues.filter((i) => /with a line break/.test(i.message));
  strictEqual(named.length, 1, named.map((i) => i.message).join(" | "));
  ok(/becomes one space/.test(named[0].message), named[0].message);
  ok(/only line breaks|reads back blank|becomes blank/.test(named[0].message), named[0].message);
});
await check("Low208/209 CONTROL: ordinary break keeps the seq-770 wording", async () => {
  const res = await writePrism(mkProject({ columns: ["Title", "A"], rows: [["r1", "x\ny"]] }), "2.2.0");
  const named = res.report.issues.filter((i) => /with a line break/.test(i.message));
  strictEqual(named.length, 1);
  ok(/becomes one space when the file is read back\. The breaks were written as-is\./.test(named[0].message), named[0].message);
});

// ── CR290 (CodeRabbit review 02:09:52Z on 6d90651e) finding fixes ──
await check("CR290-F3: grayscale preset clears per-point outlineColor too", () => {
  const layout = builtinLayoutById("builtin:grayscale-print")!;
  const opts = {
    series: { Y1: { color: "#ff0000" } },
    points: { r1: { color: "#00ff00", outlineColor: "#ff0000", size: 9 } },
  } as unknown as GraphOptions;
  const out = applyBuiltInLayout(opts, layout) as Trace;
  strictEqual(out.points?.r1?.outlineColor, undefined, "outlineColor override survives grayscale");
  strictEqual(out.points?.r1?.color, undefined);
  strictEqual(out.points?.r1?.size, 9, "non-color point style kept");
});
await check("CR290-F4: break-only titles report the reader fallback, not blank readback", async () => {
  const res = await writePrism(mkProject({ columns: ["Title", "\n"], rows: [["r1", "1.5"]] }), "2.2.0");
  const named = res.report.issues.filter((i) => /with a line break/.test(i.message));
  strictEqual(named.length, 1, named.map((i) => i.message).join(" | "));
  ok(/fallback name/.test(named[0].message), named[0].message);
  ok(!/read back blank instead of a space/.test(named[0].message), named[0].message);
  const res2 = await writePrism(mkProject({ columns: ["Title", "A"], rows: [["r1", "1"]] }, "\n"), "2.2.0");
  const named2 = res2.report.issues.filter((i) => /with a line break/.test(i.message));
  strictEqual(named2.length, 1, named2.map((i) => i.message).join(" | "));
  ok(/fallback name/.test(named2[0].message), named2[0].message);
});
await check("CR290-F1: color-only unify edit preserves peer marks (and vice versa)", () => {
  const table = {
    id: "t1", type: "table", name: "T", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y1"], rows: [["r1", "1", "2"], ["r2", "3", "4"]] },
  } as unknown as ProjectNode;
  const mkGraph = (id: string, series: Record<string, unknown>) =>
    ({
      id, type: "graph", name: id, parentId: "t1", graphType: "xy-scatter",
      unifyGroup: "grp", graphOptions: { series },
    }) as unknown as ProjectNode;
  const nodes = {
    t1: table,
    g1: mkGraph("g1", { Y1: { color: "#ff0000", shape: "circle" } }),
    g2: mkGraph("g2", { Y1: { color: "#0000ff", shape: "square" } }),
  } as Record<string, ProjectNode>;
  const oldOpts = { series: { Y1: { color: "#ff0000", shape: "circle" } } } as unknown as GraphOptions;
  // Color-only edit (grayscale clearing the hand color): peer color
  // follows, peer shape stays its own.
  const colorOnly = { series: { Y1: { shape: "circle" } } } as unknown as GraphOptions;
  const out1 = propagateUnifyStyle(nodes, "g1", oldOpts, colorOnly);
  const peer1 = (out1.g2.graphOptions as unknown as Trace).series?.Y1;
  strictEqual(peer1?.shape, "square", "marks overwritten by a color-only edit");
  strictEqual(peer1?.color, undefined, "cleared color did not propagate");
  // Marks-only edit: peer shape follows, peer color stays its own.
  const marksOnly = { series: { Y1: { color: "#ff0000", shape: "diamond" } } } as unknown as GraphOptions;
  const out2 = propagateUnifyStyle(nodes, "g1", oldOpts, marksOnly);
  const peer2 = (out2.g2.graphOptions as unknown as Trace).series?.Y1;
  strictEqual(peer2?.shape, "diamond", "mark change did not propagate");
  strictEqual(peer2?.color, "#0000ff", "color overwritten by a marks-only edit");
});

// ── Low#266 CONTROL: dataset dialog counts only plotted sets ──
await check("Low266 CONTROL: unfiltered MV scatter counts its X/Y pair, not Z", () => {
  const table: ProjectNode = {
    id: "t1", type: "table", name: "MV", parentId: null, tableType: "multiple",
    data: { columns: ["Title", "X", "Y", "Z"], rows: [["r1", "1", "2", "3"], ["r2", "4", "5", "6"]] },
  } as unknown as ProjectNode;
  const graph: ProjectNode = {
    id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter",
    graphOptions: {} as GraphOptions,
  } as unknown as ProjectNode;
  const nodes = { t1: table, g1: graph };
  const childOrder = { t1: ["g1"] };
  strictEqual(graphsShowingDataSet(nodes, childOrder, "t1", "X").length, 1);
  strictEqual(graphsShowingDataSet(nodes, childOrder, "t1", "Z").length, 0);
});

// ── Low#50/Low#51 CONTROL: linked-image hardening already on main ──
await check("Low50 CONTROL: POSIX backslash in a filename is literal", () => {
  const out = resolveLinkedPath("/lab/p.hlx", { path: "gel\\x.png" });
  strictEqual(out, "/lab/gel\\x.png");
});
await check("Low51 CONTROL: malformed SVG (mismatched tags) is refused", () => {
  const bad = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><rect></svg>`);
  throwsWith(() => linkedImageMimeForBytes("x.svg", bad), /isn't a readable image/);
  const good = new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>`);
  strictEqual(linkedImageMimeForBytes("x.svg", good), "image/svg+xml");
});

// ── Low#54 FIX (source-contract): TIFF conversion result is checked ──
await check("Low54: TIFF branch verifies the PNG result before returning it", () => {
  const src = readFileSync(new URL("../../src/views/figures/linked-panel-image.ts", import.meta.url), "utf8");
  ok(/startsWith\("data:image\/png"\)/.test(src), "encoded result checked against data:image/png");
  ok(/getContext\("2d"\)!\s*\n/.test(src) === false, "2D context null-checked, not asserted");
});

// ── Low#302 FIX (source-contract): ceiling pin checks plotted count ──
await check("Low302: graphs-ceiling asserts the plotted count in the annotation", () => {
  const src = readFileSync(new URL("../stress/graphs-ceiling.ts", import.meta.url), "utf8");
  ok(src.includes("3000 of 6000 plotted"), "annotation assertion names both counts");
});

console.log(`\nplane18/c: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
