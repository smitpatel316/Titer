// Round 11 Step 5 lane FA (plane11/cr-fix-export-grid) — CodeRabbit Highs
// from PRs #116/#135 (cohort /tmp/cr-verify-p111-165.md rows 5, 7, 70;
// backlog Highs 1, 2, 5) plus adjacent cohort row 8 (exportShapeCount
// legend-hidden series, same cap counter).
// Standalone: node --import tsx tests/plane11/cr-fix-export-grid.ts
// FIX pins fail on base (origin/main bbd22e0d) and pass on head.
// CONTROL pins pass on both — ordinary vector/raster paths unchanged.
import { readFileSync } from "node:fs";
import { exportShapeCount, VECTOR_EXPORT_SHAPE_CAP } from "../../src/views/graphs/plot-helpers";
import { parseTiterCellsFull, plainPasteBlock } from "../../src/views/tables/table-data";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const read = (rel: string) => readFileSync(rel, "utf8");

// ── #005 (cohort row 5): MCP PDF raster fallback honours the pixel cap ──
// A 960x720 layout at 1200 DPI requests 12000x9000 (108M px) uncapped;
// the cap (largestAt) allows 7500x5625.
{
  const mod = (await import("../../src/store/mcp-export")) as unknown as Record<string, unknown>;
  const pdfRasterExportSize = mod["pdfRasterExportSize"] as
    | ((s: { width: number; height: number }, dpi: number) => { widthPx: number; heightPx: number; capped: boolean; draw96: { width: number; height: number } })
    | undefined;
  check("#005 pin: pdfRasterExportSize exists", typeof pdfRasterExportSize === "function");
  if (pdfRasterExportSize) {
    const capped = pdfRasterExportSize({ width: 960, height: 720 }, 1200);
    check(
      "#005 pin: 960x720@1200 PDF-raster is capped to 7500x5625",
      capped.capped === true && capped.widthPx === 7500 && capped.heightPx === 5625,
      JSON.stringify(capped),
    );
    check(
      "#005 pin: capped draw96 is 600x450 (same inches, capped px)",
      capped.draw96.width === 600 && capped.draw96.height === 450,
      JSON.stringify(capped.draw96),
    );
    const ok300 = pdfRasterExportSize({ width: 960, height: 720 }, 300);
    check(
      "#005 control: 960x720@300 PDF-raster uncapped 3000x2250",
      ok300.capped === false && ok300.widthPx === 3000 && ok300.heightPx === 2250,
      JSON.stringify(ok300),
    );
  }
  const exportPixelSize = mod["exportPixelSize"] as (s: { width: number; height: number }, f: string, dpi: number) => { widthPx: number; capped: boolean };
  const vec = exportPixelSize({ width: 960, height: 720 }, "pdf", 1200);
  check("#005 control: vector PDF size stays uncapped layout size", vec.capped === false && vec.widthPx === 960, JSON.stringify(vec));
  const png = exportPixelSize({ width: 960, height: 720 }, "png", 1200);
  check("#005 control: PNG cap unchanged (7500x5625 capped)", png.capped === true && png.widthPx === 7500, JSON.stringify(png));
  // Source pin: every PNG-for-PDF render in mcp-export goes through the
  // capped helper (single-PDF webgl + fallback, combined-PDF webgl + fallback).
  const src = read("src/store/mcp-export.ts");
  const uses = src.split("pdfRasterExportSize(").length - 1;
  check("#005 pin: mcp-export uses pdfRasterExportSize at all 4 PDF-raster sites", uses >= 5, `uses=${uses} (1 def + 4 sites)`); // def counts as one occurrence with "("
}

// ── #007 (cohort row 7): GUI PDF raster render checks the pixel limit ───
{
  const mod = (await import("../../src/views/graphs/graph-export")) as unknown as Record<string, unknown>;
  const tooLarge = mod["tooLarge"] as ((s: { width: number; height: number }, dpi: never) => string | undefined) | undefined;
  check("#007 pin: tooLarge is exported for the raster guard", typeof tooLarge === "function");
  if (tooLarge) {
    check("#007 pin: 960x720@1200 too large", typeof tooLarge({ width: 960, height: 720 }, "1200" as never) === "string");
    check("#007 control: 960x720@300 allowed", tooLarge({ width: 960, height: 720 }, "300" as never) === undefined);
    check("#007 control: 960x720@600 allowed", tooLarge({ width: 960, height: 720 }, "600" as never) === undefined);
  }
  const src = read("src/views/graphs/graph-export.ts");
  const start = src.indexOf("async function toImage(");
  const end = src.indexOf("export async function saveGraphImage", start);
  const body = start >= 0 && end > start ? src.slice(start, end) : "";
  const guards = body.split("tooLarge(size, dpi)").length - 1;
  check("#007 pin: toImage guards both PDF raster renders with tooLarge", guards >= 2, `guards=${guards}`);
}

// ── #070 (cohort row 70): plain Ctrl+V keeps payload marks under older-text ──
{
  const src = read("src/views/tables/grid.tsx");
  check(
    "#070 pin: grid plain-paste marks not dropped by olderTextFormat",
    !src.includes("opts.olderTextFormat ? null : (parseTiterCellsFull(payload)"),
  );
  check(
    "#070 pin: grid plain-paste takes marks from the payload unconditionally",
    src.includes("const marks = parseTiterCellsFull(payload)?.marks ?? null;"),
  );
  // Behavioural controls on the helpers the grid composes: the payload
  // block wins under olderTextFormat, and its excluded mark round-trips.
  const payload = JSON.stringify({ v: 2, cells: [["5"]], excluded: [[0, 0]], backgrounds: {} });
  const block = plainPasteBlock(null, "9", { olderTextFormat: true, manyDigits: false }, payload);
  check("#070 control: payload block wins under olderTextFormat", JSON.stringify(block) === JSON.stringify([["5"]]), JSON.stringify(block));
  const marks = parseTiterCellsFull(payload)?.marks;
  check("#070 control: payload excluded mark parses", JSON.stringify(marks?.excluded) === "[[0,0]]", JSON.stringify(marks));
}

// ── Adjacent cohort row 8: shape counter skips legend-hidden traces ──────
{
  const hidden = { type: "scatter", mode: "markers", visible: "legendonly", x: new Array(60_000).fill(0), y: new Array(60_000).fill(0) };
  const off = { type: "scatter", mode: "markers", visible: false, x: [1, 2, 3], y: [1, 2, 3] };
  const shown = { type: "scatter", mode: "markers", x: [1, 2, 3], y: [1, 2, 3] };
  check("#008 pin: legendonly 60k trace counts 0 shapes", exportShapeCount([hidden]) === 0, `got ${exportShapeCount([hidden])}`);
  check("#008 pin: visible:false trace counts 0 shapes", exportShapeCount([off]) === 0, `got ${exportShapeCount([off])}`);
  check("#008 control: shown trace still counts", exportShapeCount([shown]) === 3);
  check("#008 control: hidden does not mask shown siblings", exportShapeCount([hidden, shown]) === 3);
  check("#008 control: cap constant unchanged", VECTOR_EXPORT_SHAPE_CAP === 50_000);
}

console.log(`\ncr-fix-export-grid: ${pass} pass, ${fail} fail`);
if (fail > 0) process.exit(1);
