/// <reference types="node" />
// G3-1 regression tests: fontless PDF/EPS text-as-paths outlines + print preflight inspector.
// Run: node --import tsx tests/vector-preflight.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { tiffEncode } from "../src/lib/raster-export";
import { glyphTextToPathSegs, inspectExportPreflight, measureGlyphTextWidth, svgToEps, svgToPdf, unmappedGlyphChars } from "../src/lib/vector-export";

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect x="0" y="0" width="480" height="320" fill="#ffffff"/>
  <path d="M 60 260 L 420 260" stroke="#111827" stroke-width="2" fill="none"/>
  <text x="240" y="40" font-family="Helvetica" font-size="14" text-anchor="middle" fill="#1d4ed8">Dose α ± 0.5 µM (p ≤ 0.05)</text>
</svg>`;

const BASE14_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect x="0" y="0" width="480" height="320" fill="#ffffff"/>
  <text x="240" y="40" font-family="Helvetica" font-size="14" text-anchor="middle" fill="#1d4ed8">Dose α ± 0.5 µM</text>
</svg>`;

const WIDE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400" viewBox="0 0 800 400">
  <rect x="0" y="0" width="800" height="400" fill="#ffffff"/>
  <text x="20" y="40" font-size="12" fill="#000000">Wide</text>
</svg>`;

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("glyphTextToPathSegs emits paths for ASCII, Greek, and scientific symbols", () => {
  const segs = glyphTextToPathSegs("αβΔ ± × ÷ ≤ ≥ − ° µ", 10, 40, 12, "start");
  ok(segs.length > 40, `expected > 40 segments, got ${segs.length}`);
  ok(measureGlyphTextWidth("Hello", 12) > 0);
});

check("PDF with textAsPaths=true has zero fonts and passes outlined-text preflight", () => {
  const pdf = svgToPdf(SAMPLE_SVG, { colorMode: "cmyk", textAsPaths: true });
  const report = inspectExportPreflight(pdf, "pdf", { journal: "nature", requireOutlinedText: true });
  strictEqual(report.fontCount, 0);
  strictEqual(report.textAsPaths, true);
  strictEqual(report.colorSpace, "CMYK");
  strictEqual(report.ok, true, report.warnings.join("; "));
  ok(report.widthMm !== null && Math.abs(report.widthMm - 127) < 0.2, `widthMm=${report.widthMm}`);
});

check("PDF default (textAsPaths=false) preserves Helvetica and Symbol fonts", () => {
  const pdf = svgToPdf(BASE14_SVG, { colorMode: "color" });
  const report = inspectExportPreflight(pdf, "pdf", { requireOutlinedText: true });
  ok(report.fontCount >= 2, `expected >= 2 fonts, got ${report.fonts.join(",")}`);
  strictEqual(report.textAsPaths, false);
  strictEqual(report.colorSpace, "RGB");
  strictEqual(report.ok, false);
  ok(report.warnings.some((w) => w.includes("not outlined")));
});

check("EPS with textAsPaths=true omits font prolog and has zero findfont calls", () => {
  const eps = svgToEps(SAMPLE_SVG, { colorMode: "cmyk", textAsPaths: true });
  const epsText = new TextDecoder().decode(eps);
  strictEqual(epsText.includes("TiterReEncode"), false);
  strictEqual(epsText.includes("findfont"), false);
  const report = inspectExportPreflight(eps, "eps", { journal: "nature", requireOutlinedText: true });
  strictEqual(report.fontCount, 0);
  strictEqual(report.textAsPaths, true);
  strictEqual(report.colorSpace, "CMYK");
  strictEqual(report.ok, true, report.warnings.join("; "));
});

check("TIFF CMYK 300 DPI passes preflight; 72 DPI flags warning", () => {
  const rgba = new Uint8Array(4 * 4 * 4).fill(255);
  const tiff300 = tiffEncode({ width: 4, height: 4, rgba }, 300, "cmyk");
  const r300 = inspectExportPreflight(tiff300, "tiff", { journal: "cell" });
  strictEqual(r300.colorSpace, "CMYK");
  strictEqual(r300.dpi, 300);
  strictEqual(r300.ok, true, r300.warnings.join("; "));

  const tiff72 = tiffEncode({ width: 4, height: 4, rgba }, 72, "color");
  const r72 = inspectExportPreflight(tiff72, "tiff");
  strictEqual(r72.colorSpace, "RGB");
  strictEqual(r72.dpi, 72);
  strictEqual(r72.ok, false);
  ok(r72.warnings.some((w) => w.includes("300 DPI")));
});

check("journal max-width check flags oversized Nature PDF", () => {
  const pdf = svgToPdf(WIDE_SVG, { textAsPaths: true });
  const report = inspectExportPreflight(pdf, "pdf", { journal: "nature" });
  strictEqual(report.ok, false);
  ok(report.warnings.some((w) => w.includes("NATURE")));
});

check("sweep176 E19: unmapped glyphs reported via callback; tab/combining normalized", () => {
  deepStrictEqual(unmappedGlyphChars("a\tb\nc"), []);
  deepStrictEqual(unmappedGlyphChars("Cafe\u0301"), []);
  ok(unmappedGlyphChars("mean \u{1F600}").length === 1);
  const reported: string[] = [];
  svgToPdf(SAMPLE_SVG.replace("Dose α ± 0.5 µM (p ≤ 0.05)", "Dose \u{1F600}"), {
    textAsPaths: true,
    onUnmappedGlyphs: (chars) => reported.push(...chars),
  });
  strictEqual(reported.length, 1);
});

console.log(`\n${passed}/${passed} checks passed.`);
