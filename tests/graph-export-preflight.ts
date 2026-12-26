/// <reference types="node" />
// G3-1b regression tests: graph-export exportAndPreflightSvg helper for PDF/EPS.
// Run: node --import tsx tests/graph-export-preflight.ts
import { ok, strictEqual } from "node:assert/strict";
import { exportAndPreflightSvg } from "../src/views/graphs/graph-export";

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

console.log(`\n${passed}/${passed} checks passed.`);
