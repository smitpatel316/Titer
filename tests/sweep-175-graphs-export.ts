/// <reference types="node" />
// Sweep 175 Lane B pins (B4-B13). UNRUN in the fix lane per brief.
// Run: node --import tsx tests/sweep-175-graphs-export.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { composeHybridVectorSvg } from "../src/lib/hybrid-svg-export";
import { inspectExportPreflight } from "../src/lib/export-preflight";
import { equalizeFigureBaselines } from "../src/lib/figure-baselines";
import { glyphTextToPathSegs, unmappedGlyphChars } from "../src/lib/vector-glyph-paths";
import {
  MAX_SERIES_NAME_CHARS,
  parseStylePreset,
  serializeStylePreset,
  validateStyleOption,
} from "../src/lib/graph-style-presets";
import { buildSynergyHeatmapData } from "../src/views/graphs/synergy-heatmap";
import { buildGraphSummaryRows } from "../src/views/graphs/graph-a11y";
import type { DrugSynergyResult, SynergySummary } from "../src/stats/grouped/drug-synergy";
import type { TableData } from "../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed++; console.log(`ok   ${name}`); };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
const hybrid = (vectorSvg: string, rasterPngBase64 = PNG) =>
  composeHybridVectorSvg({ vectorSvg, rasterPngBase64, plotBox: { x: 0, y: 0, width: 10, height: 10 }, pointCount: 9000, stripVectorPoints: true });

check("B4 hybrid: nested g.points stripped whole; > in attr; self-closing root", () => {
  const nested = hybrid('<svg data-note="a>b"><g class="points"><g><circle/></g><circle id="inner"/></g><text>keep</text></svg>');
  ok(!nested.svg.includes('id="inner"') && nested.svg.includes("keep") && nested.svg.includes('data-note="a>b"'));
  const selfClosing = hybrid('<svg xmlns="http://www.w3.org/2000/svg"/>');
  ok(selfClosing.svg.includes("data-titer-hybrid-layer") && selfClosing.svg.endsWith("</svg>"));
});

check("B4 hybrid: sanitizer catches onload/foreignObject/animate, allows javascript: text, validates b64", () => {
  throws(() => hybrid('<svg onload="alert(1)"></svg>'), /event-handler/);
  throws(() => hybrid("<svg><foreignObject><body/></foreignObject></svg>"), /foreignobject/);
  throws(() => hybrid('<svg><animate attributeName="href" values="javascript:alert(1)"/></svg>'), /animate/);
  ok(hybrid("<svg><text>javascript: is a scheme</text></svg>").svg.includes("javascript: is a scheme"));
  throws(() => hybrid("<svg></svg>", PNG.slice(0, -2) + '"/>'), /base64/);
});

const summary = (deltaMatrix: number[][], extra: Partial<SynergySummary> = {}): SynergySummary => ({
  model: "bliss", meanScore: 0, maxScore: 20, minScore: -20,
  classification: "additive", deltaMatrix, ...extra,
});
const synergyResult = (s: SynergySummary): DrugSynergyResult => ({
  bliss: s, hsa: s, loewe: s, zip: s, inhibitionMatrix: [], notes: [],
});

check("B5/B6 synergy: non-finite is a null gap, warning in layout, antagonism marker, labels unique, scale copied", () => {
  const input = { dosesA: [0, 1.0001], dosesB: [0, 1.0002], matrix: [[0, 0], [0, 0]] };
  const hm = buildSynergyHeatmapData(input, synergyResult(summary([[0, Number.NaN], [-20, 20]], { unidentifiable: true })));
  strictEqual(hm.zMatrix[0]![1], null);
  ok(JSON.stringify(hm.plotlyLayout).includes("unidentifiable"));
  ok(String((hm.plotlyLayout.title as { text: string }).text).includes("do not interpret"));
  strictEqual(new Set(hm.yLabels).size, hm.yLabels.length);
  const hm2 = buildSynergyHeatmapData(input, synergyResult(summary([[0, 5], [-20, 20]])));
  ok(hm2.plotlyData.some((t) => t.name === "Peak antagonism"));
  ok(hm2.plotlyData.some((t) => t.name === "Peak synergy"));
  hm2.colorscale[0]![1] = "#000000";
  const hm3 = buildSynergyHeatmapData(input, synergyResult(summary([[0, 5], [-20, 20]])));
  strictEqual(hm3.colorscale[0]![1], "#2166ac");
  throws(
    () => buildSynergyHeatmapData(input, synergyResult(summary([[0, 5]]))),
    /dimensions/,
  );
});

check("B7 preflight: unknown journal width and fontless non-outlined do not pass", () => {
  const empty = inspectExportPreflight(new TextEncoder().encode("%PDF-1.4\n%%EOF"), "pdf", {
    journal: "nature", requireOutlinedText: true,
  });
  strictEqual(empty.ok, false);
  ok(empty.warnings.some((w) => w.includes("could not be determined")));
  ok(empty.warnings.some((w) => w.includes("not outlined")));
});

check("B7 preflight: CRLF + filter-array content stream is read; image stream is not", () => {
  const pdf = "%PDF-1.4\r\n1 0 obj\r\n<< /MediaBox [0 0 612 792] /Length 30 >>\r\nstream\r\n1 0 0 rg 10 10 m 20 20 l S\r\nendstream\r\nendobj\r\n%%EOF";
  const report = inspectExportPreflight(new TextEncoder().encode(pdf), "pdf", {});
  strictEqual(report.colorSpace, "RGB");
  strictEqual(report.textAsPaths, true);
  // Filter as an array (B7) still inflates; an image stream's bytes
  // are not scanned as operators.
  const ops = deflateSync(Buffer.from("0 0 1 rg 10 10 m 20 20 l S"));
  const head = new TextEncoder().encode(
    "%PDF-1.4\n<< /MediaBox [0 0 612 792] /Filter [/FlateDecode] >>\nstream\n",
  );
  const mid = new TextEncoder().encode(
    "\nendstream\n<< /Subtype /Image /Width 1 /Height 1 >>\nstream\n1 0 0 0 k\nendstream\n%%EOF",
  );
  const bytes = new Uint8Array(head.length + ops.length + mid.length);
  bytes.set(head, 0); bytes.set(ops, head.length); bytes.set(mid, head.length + ops.length);
  const filtered = inspectExportPreflight(bytes, "pdf", {});
  strictEqual(filtered.colorSpace, "RGB", "flate array stream read; image CMYK bytes ignored");
});

function tiff(opts: { magic?: number; xRes: number; yRes: number; unit: number }): Uint8Array {
  // Minimal little-endian TIFF: width/height 1000px, X/Y resolution, unit.
  const entries: [number, number, number, number][] = [
    [256, 4, 1, 1000], [257, 4, 1, 1000],
    [282, 5, 1, 8 + 2 + 5 * 12 + 4], [283, 5, 1, 8 + 2 + 5 * 12 + 12],
    [296, 3, 1, opts.unit],
  ];
  const buf = new Uint8Array(8 + 2 + entries.length * 12 + 4 + 16);
  const v = new DataView(buf.buffer);
  buf[0] = 0x49; buf[1] = 0x49; v.setUint16(2, opts.magic ?? 42, true); v.setUint32(4, 8, true);
  v.setUint16(8, entries.length, true);
  entries.forEach(([tag, type, count, val], i) => {
    const off = 10 + i * 12;
    v.setUint16(off, tag, true); v.setUint16(off + 2, type, true);
    v.setUint32(off + 4, count, true); v.setUint32(off + 8, val, true);
  });
  const rat = 8 + 2 + entries.length * 12 + 4;
  v.setUint32(rat, opts.xRes, true); v.setUint32(rat + 4, 1, true);
  v.setUint32(rat + 8, opts.yRes, true); v.setUint32(rat + 12, 1, true);
  return buf;
}

check("B8 TIFF: anisotropic dpi, unit 1 is not inches, magic validated", () => {
  const aniso = inspectExportPreflight(tiff({ xRes: 300, yRes: 150, unit: 2 }), "tiff", {});
  strictEqual(aniso.dpi, 150);
  ok(Math.abs(aniso.widthMm! - (1000 / 300) * 25.4) < 0.01);
  ok(Math.abs(aniso.heightMm! - (1000 / 150) * 25.4) < 0.01);
  strictEqual(inspectExportPreflight(tiff({ xRes: 300, yRes: 300, unit: 1 }), "tiff", {}).dpi, null);
  strictEqual(inspectExportPreflight(tiff({ magic: 43, xRes: 300, yRes: 300, unit: 2 }), "tiff", {}).dpi, null);
});

check("B9 glyphs: common set mapped, unmapped reported", () => {
  const common = "≈≠∞√→·•–—‘’“”…²³⁻¹Åé";
  deepStrictEqual(unmappedGlyphChars(common), []);
  ok(glyphTextToPathSegs(common, 0, 20, 12).length > common.length);
  deepStrictEqual(unmappedGlyphChars("a☃b☃"), ["☃"]);
});

check("B10 baselines: invalid inputs throw", () => {
  const spec = { panelId: "A", row: 0, col: 0, leftPx: 10, rightPx: 10, topPx: 10, bottomPx: 10 };
  const opts = { rows: 1, cols: 1, widthMm: 100, heightMm: 80 };
  throws(() => equalizeFigureBaselines([{ ...spec, leftPx: Number.NaN }], opts), /leftPx/);
  throws(() => equalizeFigureBaselines([{ ...spec, bottomPx: -1 }], opts), /bottomPx/);
  throws(() => equalizeFigureBaselines([spec], { ...opts, rows: 0 }), /rows\/cols/);
  throws(() => equalizeFigureBaselines([{ ...spec, row: 3 }], opts), /outside/);
});

check("B11 a11y: 100k values do not RangeError", () => {
  const rows = Array.from({ length: 100_000 }, (_, i) => [String(i), "1"]);
  const data: TableData = { columns: ["Title", "A"], rows };
  const summaryRows = buildGraphSummaryRows(data);
  strictEqual(summaryRows[0]!.n, 100_000);
  strictEqual(summaryRows[0]!.mean, 1);
});

check("B12/B13 presets: 5/7-digit hex rejected, serialize validates, one series cap", () => {
  strictEqual(validateStyleOption("lineColor", "#12345"), undefined);
  strictEqual(validateStyleOption("lineColor", "#1234567"), undefined);
  strictEqual(validateStyleOption("lineColor", "#1234"), "#1234");
  strictEqual(validateStyleOption("lineColor", "#12345678"), "#12345678");
  throws(
    () => serializeStylePreset({
      schemaVersion: 1, id: "x", name: "X",
      options: { lineColor: "#12345" } as never,
    }),
    /invalid style preset/,
  );
  const long = "s".repeat(300);
  const parsed = parseStylePreset(JSON.stringify({
    schemaVersion: 1, id: "x", name: "X", options: {}, series: [long],
  }));
  ok(parsed.ok && parsed.preset.series![0]!.length === MAX_SERIES_NAME_CHARS);
});

console.log(`\n${passed}/${passed} checks passed.`);
