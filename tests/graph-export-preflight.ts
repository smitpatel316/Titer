/// <reference types="node" />
// G3-1b regression tests: graph-export exportAndPreflightSvg helper for PDF/EPS.
// Run: node --import tsx tests/graph-export-preflight.ts
import { ok, strictEqual } from "node:assert/strict";
import { exportAndPreflightSvg } from "../src/views/graphs/graph-export";
import { inspectExportPreflight } from "../src/lib/export-preflight";

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
  <rect x="0" y="0" width="480" height="320" fill="#ffffff"/>
  <text x="240" y="40" font-family="Helvetica" font-size="14" text-anchor="middle" fill="#1d4ed8">Mean ± SD</text>
</svg>`;

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("PDF and EPS with textAsPaths=true and CMYK pass Nature outlined preflight", () => {
  for (const format of ["pdf", "eps"] as const) {
    const { bytes, preflight } = exportAndPreflightSvg(SVG, format, {
      colorMode: "cmyk",
      textAsPaths: true,
      journal: "nature",
      requireOutlinedText: true,
    });
    ok(bytes.length > 50);
    strictEqual(preflight.fontCount, 0);
    strictEqual(preflight.textAsPaths, true);
    strictEqual(preflight.colorSpace, "CMYK");
    strictEqual(preflight.ok, true, preflight.warnings.join("; "));
  }
});

check("textAsPaths=false triggers warning when requireOutlinedText=true", () => {
  const { preflight } = exportAndPreflightSvg(SVG, "pdf", {
    colorMode: "color",
    textAsPaths: false,
    requireOutlinedText: true,
  });
  strictEqual(preflight.ok, false);
  ok(preflight.fontCount >= 1);
  ok(preflight.warnings.some((w) => w.includes("not outlined")));
});

check("sweep176 E15: nested stream dict does not fake page ops", () => {
  const pdf = new TextEncoder().encode(
    "%PDF-1.4\n" +
      "1 0 obj\n<< /Type /Page /MediaBox [0 0 360 288] >>\nendobj\n" +
      "2 0 obj\n<< /Subtype /Image /Filter /FlateDecode /DecodeParms << /Predictor 12 /Columns 3 >> /Length 30 >>\n" +
      "stream\n1 0 0 rg 10 10 m 20 20 l S\nendstream\nendobj\n%%EOF\n",
  );
  const report = inspectExportPreflight(pdf, "pdf");
  strictEqual(report.colorSpace, "Unknown");
  strictEqual(report.textAsPaths, false);
});

check("sweep176 E15: CropBox, UserUnit, Rotate, and widest page decide dimensions", () => {
  const pdf = new TextEncoder().encode(
    "%PDF-1.4\n" +
      "1 0 obj\n<< /Type /Page /MediaBox [0 0 720 576] /CropBox [0 0 360 288] >>\nendobj\n" +
      "2 0 obj\n<< /Type /Page /MediaBox [0 0 288 360] /Rotate 90 /UserUnit 2 >>\nendobj\n%%EOF\n",
  );
  const report = inspectExportPreflight(pdf, "pdf", { journal: "nature" });
  // Page 1 crop: 360pt = 127mm. Page 2 rotated+scaled: 360*2pt = 254mm wide.
  ok(report.widthMm !== null && Math.abs(report.widthMm - 254) < 0.2, `widthMm=${report.widthMm}`);
  strictEqual(report.ok, false);
});

check("sweep176 E19: unmapped glyphs surface in preflight; tab/combining marks do not box", () => {
  const emojiSvg = SVG.replace("Mean ± SD", "Mean \u{1F600}");
  const { preflight } = exportAndPreflightSvg(emojiSvg, "pdf", { textAsPaths: true });
  strictEqual(preflight.ok, false);
  ok(preflight.warnings.some((w) => w.includes("no glyph")), preflight.warnings.join("; "));
  const tabSvg = SVG.replace("Mean ± SD", "Cafe\u0301\tmean");
  const clean = exportAndPreflightSvg(tabSvg, "pdf", { textAsPaths: true });
  ok(!clean.preflight.warnings.some((w) => w.includes("no glyph")), clean.preflight.warnings.join("; "));
});

console.log(`\n${passed}/${passed} checks passed.`);
