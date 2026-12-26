/// <reference types="node" />
// Roadmap G3-4b unit tests: estimateHybridExport & composeHybridVectorSvg safety.
import { ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { estimateHybridExport } from "../src/lib/hybrid-export-plan";
import { composeHybridVectorSvg } from "../src/lib/hybrid-svg-export";

let checks = 0;
const check = (name: string, fn: () => void) => {
  fn();
  checks++;
  console.log(`ok   ${name}`);
};

const VALID_PNG_B64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]).toString("base64");

check("recommends pure vector for sparse plot and hybrid with large savings for dense plot", () => {
  const sparse = estimateHybridExport(500, 40_000, 2_000);
  strictEqual(sparse.recommended, false);

  const dense = estimateHybridExport(100_000, 120_000, 4_000);
  strictEqual(dense.recommended, true);
  ok(dense.estimatedHybridSvgKb < dense.estimatedRawSvgKb);
  ok(dense.savingsPercent > 90);
});

check("composeHybridVectorSvg composes valid SVG and rejects script injection", () => {
  const res = composeHybridVectorSvg({
    vectorSvg: '<svg viewBox="0 0 100 100"><g class="points"><circle cx="1" cy="1" r="1"/></g><text>Axis</text></svg>',
    rasterPngBase64: VALID_PNG_B64,
    plotBox: { x: 10, y: 10, width: 80, height: 80 },
    pointCount: 50_000,
    stripVectorPoints: true,
  });
  ok(res.byteLength > 0);
  ok(!res.svg.includes("<circle"));

  throws(() =>
    composeHybridVectorSvg({
      vectorSvg: '<svg><script>alert(1)</script></svg>',
      rasterPngBase64: VALID_PNG_B64,
      plotBox: { x: 0, y: 0, width: 10, height: 10 },
      pointCount: 100,
    }),
  );
});

check("sweep176 C11: compose and export are separate, result snapshots DPI", () => {
  const src = readFileSync("src/components/hybrid-export-dialog.tsx", "utf8");
  ok(src.includes('data-testid="hybrid-export-export"'));
  ok(src.includes("onExportHybrid(result.composed, result.dpi)"));
  ok(!src.includes("onExportHybrid?.(composed, dpi)"));
  ok(src.includes("composed.byteLength - pngBytes"));
});

console.log(`\n${checks}/${checks} checks passed.`);
