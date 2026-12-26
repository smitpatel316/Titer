/// <reference types="node" />
// G3-2b regression tests: multi-panel figure plot-area baseline equalizer.
// Run: node --import tsx tests/figure-baselines.ts
import { ok, strictEqual, throws } from "node:assert/strict";
import { equalizeFigureBaselines } from "../src/lib/figure-baselines";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("equalizes per-column and per-row margins to zero baseline delta on Nature 183 mm 2x2 grid", () => {
  const res = equalizeFigureBaselines(
    [
      { panelId: "A", row: 0, col: 0, leftPx: 40, rightPx: 12, topPx: 20, bottomPx: 30 },
      { panelId: "B", row: 0, col: 1, leftPx: 50, rightPx: 16, topPx: 26, bottomPx: 58 },
      { panelId: "C", row: 1, col: 0, leftPx: 72, rightPx: 10, topPx: 18, bottomPx: 40 },
      { panelId: "D", row: 1, col: 1, leftPx: 44, rightPx: 20, topPx: 22, bottomPx: 36 },
    ],
    { rows: 2, cols: 2, widthMm: 183, heightMm: 140, dpi: 96, gapMm: 4, journalId: "nature" },
  );
  strictEqual(res.figureWidthPt, 518.74);
  strictEqual(res.maxRowBaselineDeltaPx, 0);
  strictEqual(res.warnings.length, 0);

  const a = res.panels.find((p) => p.panelId === "A")!;
  const b = res.panels.find((p) => p.panelId === "B")!;
  const c = res.panels.find((p) => p.panelId === "C")!;
  strictEqual(a.marginLeft, 72);
  strictEqual(c.marginLeft, 72);
  strictEqual(a.marginBottom, 58);
  strictEqual(b.marginBottom, 58);
});

check("warns loudly when panel plot area shrinks below 40 px", () => {
  const res = equalizeFigureBaselines(
    [{ panelId: "Tiny", row: 0, col: 0, leftPx: 120, rightPx: 120, topPx: 80, bottomPx: 80 }],
    { rows: 1, cols: 1, widthMm: 60, heightMm: 45, dpi: 96 },
  );
  ok(res.warnings.length === 1 && res.warnings[0]!.includes("cramped"));
});

check("sweep176 E21: grid cap, duplicate panel/cell refused, plot area clamped", () => {
  const spec = { panelId: "A", row: 0, col: 0, leftPx: 10, rightPx: 10, topPx: 10, bottomPx: 10 };
  throws(
    () => equalizeFigureBaselines([spec], { rows: 1_000_000_000, cols: 1, widthMm: 183, heightMm: 100 }),
    /too large/,
  );
  throws(
    () =>
      equalizeFigureBaselines([spec, { ...spec, row: 0, col: 1 }], {
        rows: 1, cols: 2, widthMm: 183, heightMm: 100,
      }),
    /duplicate panelId/,
  );
  throws(
    () =>
      equalizeFigureBaselines([spec, { ...spec, panelId: "B" }], {
        rows: 1, cols: 1, widthMm: 183, heightMm: 100,
      }),
    /share cell/,
  );
  const cramped = equalizeFigureBaselines(
    [{ panelId: "Tiny", row: 0, col: 0, leftPx: 500, rightPx: 500, topPx: 500, bottomPx: 500 }],
    { rows: 1, cols: 1, widthMm: 60, heightMm: 45, dpi: 96 },
  );
  strictEqual(cramped.panels[0]!.plotWidthPx, 0);
  strictEqual(cramped.panels[0]!.plotHeightPx, 0);
});

console.log(`\n${passed}/${passed} checks passed.`);
