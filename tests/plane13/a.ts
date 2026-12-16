/// <reference types="node" />
// Round 13 Lane A pins (graphs/export cluster remainder): backlog items
// Low#218/#220/#334/#331/#332/#333, Low#80 SEM twin, Low#101/#102,
// Low#168, Low#130, Low#326, Low#52 — re-verified against origin/main
// 6458ce43 before fixing. Standalone:
//   node --import tsx tests/plane13/a.ts
// Exit 1 while any check fails (base pins FAIL, head pins PASS).
// test:plane13 wiring into `npm test` is deferred to the drain (Atlas).
import { readFileSync } from "node:fs";
import { ok, strictEqual } from "node:assert/strict";
import { mergeGraphTables } from "../../src/lib/multi-table";
import { readTable, type Column } from "../../src/lib/dataset";
import type { DrawingObject, TableData } from "../../src/store/types";
import {
  distributeObjects,
  normalizeCrop,
  normalizeRotationDeg,
  objectsInMarquee,
  parseDrawingTransfer,
  serializeDrawingTransfer,
} from "../../src/lib/layout-objects";
import { summaryErrorAt } from "../../src/views/graphs/plot-helpers";
import { parseTicksText } from "../../src/views/graphs/panel-controls";
import { svgToEps } from "../../src/lib/vector-export";

let pass = 0;
let fail = 0;
const check = (name: string, fn: () => void) => {
  try {
    fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
let seq = 0;
const freshId = () => `fresh-${++seq}`;

// ── Low#218 (PR137 r4936396476): merged graphs keep label types ─────────
check("Low218: merged columns keep variableType (primary padded + extra reindexed)", () => {
  const primary: TableData = {
    columns: ["Title", "Y1"],
    rows: [
      ["r1", "1"],
      ["r2", "2"],
    ],
    variableTypes: { Y1: { type: "label", manual: true } },
  };
  const extra: TableData = {
    columns: ["Title", "Lab", "Y2"],
    rows: [
      ["x", "a", "9"],
      ["y", "b", "8"],
    ],
    variableTypes: {
      Lab: { type: "label", manual: true },
      Y2: { type: "continuous", manual: true },
    },
  };
  const merged = mergeGraphTables(
    { id: "p", name: "P", tableType: "multiple", data: primary },
    [{ id: "e", name: "E", tableType: "multiple", data: extra }],
  );
  const byName = new Map(merged.dataset.columns.map((c) => [c.name, c]));
  strictEqual(byName.get("Y1")?.variableType, "label", "primary padded column loses its label type");
  const lab = [...byName.values()].find((c) => c.name.endsWith("Lab"));
  strictEqual(lab?.variableType, "label", "extra reindexed column loses its label type");
});
// Control: untyped columns stay untyped (no invented type on merge).
check("Low218 control: untyped merged columns carry no variableType", () => {
  const plain: TableData = { columns: ["Title", "Y1"], rows: [["r1", "1"]] };
  const merged = mergeGraphTables({ id: "p", name: "P", tableType: "multiple", data: plain }, []);
  strictEqual(merged.dataset.columns.find((c) => c.name === "Y1")?.variableType, undefined);
});

// ── Low#334 (PR154 r4938168581): paste preserves valid dimensions ───────
check("Low334: parseDrawingTransfer preserves a 2x3 object's dimensions", () => {
  const obj: DrawingObject = { id: "o1", kind: "rect", x: 10, y: 10, width: 2, height: 3 };
  const pasted = parseDrawingTransfer(serializeDrawingTransfer([obj], ["o1"]), freshId);
  strictEqual(pasted?.length, 1);
  strictEqual(pasted![0]!.width, 2);
  strictEqual(pasted![0]!.height, 3);
});

// ── Low#331: distribution never produces negative coordinates ───────────
check("Low331: distributeObjects of heavily overlapping objects stays non-negative", () => {
  const objs: DrawingObject[] = [
    { id: "a", kind: "rect", x: 0, y: 0, width: 1, height: 10 },
    { id: "b", kind: "rect", x: 0, y: 0, width: 100, height: 10 },
    { id: "c", kind: "rect", x: 0, y: 0, width: 100, height: 10 },
    { id: "d", kind: "rect", x: 0, y: 0, width: 100, height: 10 },
  ];
  const patches = distributeObjects(objs, ["a", "b", "c", "d"], "horizontal");
  for (const [id, patch] of patches) ok((patch.x ?? 0) >= 0, `object ${id} distributed to x=${patch.x}`);
});

// ── Low#332: marquee uses rotated geometry ──────────────────────────────
check("Low332: marquee selects by rotated quad, not the axis-aligned box", () => {
  // A 100x10 bar rotated 45 degrees about its centre (50,5): its right tip
  // reaches ~(85,40). A small rect there overlaps the rotated bar but sits
  // inside its unrotated box only near the tip... use the converse too:
  // a rect at the box's far corner (95..100, 0..5) the rotated bar misses.
  const bar: DrawingObject = { id: "bar", kind: "rect", x: 0, y: 0, width: 100, height: 10, rotation: 45 };
  const tipHit = objectsInMarquee([bar], { x: 78, y: 32, width: 10, height: 10 });
  ok(tipHit.includes("bar"), "marquee over the rotated tip should select the bar");
  const cornerMiss = objectsInMarquee([bar], { x: 96, y: 0, width: 4, height: 4 });
  ok(!cornerMiss.includes("bar"), "marquee over the unrotated corner the bar rotated away from should miss");
});

// ── Low#333: rounded crop stays inside the source ───────────────────────
check("Low333: normalizeCrop rounding never exceeds the source rect", () => {
  const crop = normalizeCrop({ left: 0.12345, top: 0.33335, width: 0.87655, height: 0.66665 });
  ok(crop, "expected a crop");
  ok(crop!.left + crop!.width <= 1, `left+width=${crop!.left + crop!.width} escapes the source`);
  ok(crop!.top + crop!.height <= 1, `top+height=${crop!.top + crop!.height} escapes the source`);
});

// ── Low#80 twin: SEM display survives a blank N ─────────────────────────
check("Low80 twin: blank-N SEM set keeps its SEM for sem error bars, sd stays null", () => {
  const data: TableData = {
    columns: ["Title", "A:Mean", "A:SEM", "A:N"],
    rows: [
      ["r1", "10", "2", null],
      ["r2", "12", "3", "9"],
    ],
    groups: 1,
    replicates: 3,
    summary: "sem",
  };
  const cols = readTable(data).sets[0]!.columns;
  const col = cols[0]!;
  strictEqual((col.spread as Column["spread"])?.sem?.[0], 2, "stored SEM discarded when N is blank");
  strictEqual(summaryErrorAt(cols, 0, "mean-sd-n", "sem").error, 2);
  strictEqual(summaryErrorAt(cols, 0, "mean-sd-n", "sd").error, null, "SD without N must stay missing, never guessed");
  // With N present the conversion still runs (SEM 3, N 9 -> SD 9, SEM 3).
  strictEqual(summaryErrorAt(cols, 1, "mean-sd-n", "sd").error, 9);
});

// ── Low#220 (PR137 r4936396508): tick edit acceptance at the 500 cap ────
const panelControls = src("views/graphs/panel-controls.tsx");
check("Low220: TicksRow rejects an over-cap edit instead of storing it", () => {
  ok(/MAX_TICKS|length > 500/.test(panelControls), "TicksRow has no persisted-limit guard");
  const at = panelControls.indexOf("onBlur");
  const guard = panelControls.indexOf("500", at);
  const change = panelControls.indexOf("onChange(parsed", at);
  ok(at >= 0 && guard > at && change > guard, "the cap guard must run before onChange in the blur handler");
});
// Control: the parser itself is unchanged (rejection lives at acceptance).
check("Low220 control: parseTicksText still parses 501 positions", () => {
  strictEqual(parseTicksText(Array.from({ length: 501 }, (_, i) => String(i)).join(",")).length, 501);
});

// ── Low#101 (PR77 r4922926738): malformed matrix() refuses, not identity ─
check("Low101: svgToEps refuses a 5-number matrix() transform", () => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><g transform="matrix(1 0 0 1 5)"><rect x="0" y="0" width="5" height="5"/></g></svg>`;
  let refused = false;
  try {
    svgToEps(svg);
  } catch {
    refused = true;
  }
  ok(refused, "a matrix() with five numbers silently became the identity");
});

// ── Low#102 (PR77 r4922926743): finite guard on arc conversion ──────────
check("Low102: arcToCubics guards non-finite operands/parts", () => {
  const svgLib = src("lib/vector-export-svg.ts");
  ok(/arcToCubics[\s\S]{0,400}Number\.isFinite|Number\.isFinite[\s\S]{0,200}arcToCubics/.test(svgLib) || /finite/.test(svgLib.slice(svgLib.indexOf("function arcToCubics"), svgLib.indexOf("function arcToCubics") + 3000)) && svgLib.slice(svgLib.indexOf("function arcToCubics")).includes("Number.isFinite"), "arcToCubics has no finite-operand guard");
});

// ── Low#168 (PR116 r4926253738): combined figure shape cap ──────────────
check("Low168: figure SVG export counts shapes across all panels", () => {
  const figExp = src("views/figures/figure-export.ts");
  ok(/totalShapes|combinedShapes|shapes \+=|shapeTotal/.test(figExp), "no across-panel shape total in figure-export");
  ok(/VectorExportError\(vectorExportTooLarge\(/.test(figExp), "over-cap combined figure does not refuse with the panel message");
});

// ── Low#130 (PR89 r4923453562): announcement tied to completed draw ─────
check("Low130: live announcement publishes only after the draw completes", () => {
  const gv = src("views/graphs/graph-view.tsx");
  ok(!gv.includes("hasData && !plotEl"), "stale-plotEl guard still announces before the current draw");
  const drawnAt = gv.indexOf("setDrawn(fig.data)");
  const publishAt = gv.indexOf("livePublishRef.current()", drawnAt);
  ok(drawnAt >= 0 && publishAt > drawnAt, "no completion publish after setDrawn in the draw effect");
});

// ── Low#326 (PR154 r4938168492): menu Copy/Paste transfer drawings ──────
check("Low326: Edit-menu Copy/Paste route to the drawing transfer when a selection is active", () => {
  const menu = src("app-menu.ts");
  ok(menu.includes("titer:drawing-copy") && menu.includes("titer:drawing-paste"), "app-menu never dispatches the drawing transfer");
  const layer = src("components/drawing-objects.tsx");
  ok(layer.includes("titer:drawing-copy") && layer.includes("titer:drawing-paste"), "drawing layer does not listen for menu transfer events");
});

// ── Low#52 (PR49): Locate with the same file retries the read ───────────
check("Low52: locating the same file bumps the linked-image reload key", () => {
  const fv = src("views/figures/figure-view.tsx");
  const keyAt = fv.indexOf("linkedKey");
  ok(/locateNonce|locateRetries|retryNonce|locateRetry/.test(fv.slice(keyAt, keyAt + 800)), "linkedKey ignores a same-file Locate retry");
  ok(/setLocate/.test(fv) || /locateRetries/.test(fv), "locateImage never bumps a retry counter");
});

// ── Controls (pass on base and head): already-fixed behaviours hold ─────
check("control Low330: 359.9999 degrees rounds back to unrotated", () => {
  strictEqual(normalizeRotationDeg(359.9999), 0);
});
check("control: parseDrawingTransfer round-trips ordinary dimensions", () => {
  const obj: DrawingObject = { id: "o1", kind: "rect", x: 10, y: 10, width: 30, height: 40 };
  const pasted = parseDrawingTransfer(serializeDrawingTransfer([obj], ["o1"]), freshId);
  strictEqual(pasted![0]!.width, 30);
});

console.log(`\nplane13/a: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
