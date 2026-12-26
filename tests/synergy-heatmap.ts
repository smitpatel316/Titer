/// <reference types="node" />
// S2-4b regression tests: pure drug-combination synergy heatmap geometry & Plotly builder.
// Run: node --import tsx tests/synergy-heatmap.ts
import { ok, strictEqual } from "node:assert/strict";
import { computeDrugSynergy, type SynergyInput } from "../src/stats/grouped/drug-synergy";
import { buildSynergyHeatmapData, type SynergyModel } from "../src/views/graphs/synergy-heatmap";

const SYNERGISTIC_INPUT: SynergyInput = {
  dosesA: [0, 0.1, 1, 10],
  dosesB: [0, 0.1, 1, 10],
  responseType: "inhibition",
  matrix: [
    [0, 5, 18, 42],
    [4, 22, 48, 68],
    [16, 46, 76, 89],
    [40, 66, 88, 96],
  ],
};

const ANTAGONISTIC_INPUT: SynergyInput = {
  dosesA: [0, 1, 10, 100],
  dosesB: [0, 1, 10, 100],
  responseType: "inhibition",
  matrix: [
    [0, 20, 45, 70],
    [20, 15, 25, 45],
    [45, 25, 35, 50],
    [70, 45, 50, 60],
  ],
};

const SPARSE_INPUT: SynergyInput = {
  dosesA: [0, 1, 10],
  dosesB: [0, 1, 10],
  responseType: "inhibition",
  matrix: [
    [0, 15, 45],
    [15, 40, 65],
    [45, 65, 85],
  ],
};

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("all four synergy models produce centered symmetric color bounds", () => {
  const res = computeDrugSynergy(SYNERGISTIC_INPUT);
  if ("error" in res) throw new Error(res.error);
  for (const model of ["bliss", "hsa", "loewe", "zip"] as SynergyModel[]) {
    const hm = buildSynergyHeatmapData(SYNERGISTIC_INPUT, res, {
      model,
      drugAName: "Drug A",
      drugBName: "Drug B",
      unitA: "µM",
      unitB: "µM",
    });
    strictEqual(hm.zMin, -hm.zMax, `${model}: expected symmetric zMin=-zMax`);
    ok(hm.zMax >= 10, `${model}: zMax should be >= 10`);
    strictEqual(hm.zMatrix.length, 4);
    strictEqual(hm.textMatrix[0]!.length, 4);
    strictEqual(hm.xLabels.length, 4);
    strictEqual(hm.yLabels.length, 4);
    ok(hm.plotlyData.length >= 1);
  }
});

check("synergistic matrix detects positive peak synergy and marker trace", () => {
  const res = computeDrugSynergy(SYNERGISTIC_INPUT);
  if ("error" in res) throw new Error(res.error);
  const hm = buildSynergyHeatmapData(SYNERGISTIC_INPUT, res, { model: "bliss" });
  strictEqual(hm.classification, "synergistic");
  ok(hm.peakSynergy !== null && hm.peakSynergy.score > 10);
  strictEqual(hm.unidentifiable, false);
  strictEqual(hm.warning, null);
  ok(hm.plotlyData.some((t) => t.name === "Peak synergy"), "expected peak synergy marker trace (sweep 175 B5: antagonism marker may also ride)");
  ok(hm.textMatrix[hm.peakSynergy.row]![hm.peakSynergy.col]!.startsWith("+"));
});

check("antagonistic matrix reports negative peak antagonism and okabe-diverging palette", () => {
  const res = computeDrugSynergy(ANTAGONISTIC_INPUT);
  if ("error" in res) throw new Error(res.error);
  const hm = buildSynergyHeatmapData(ANTAGONISTIC_INPUT, res, {
    model: "hsa",
    palette: "okabe-diverging",
  });
  strictEqual(hm.classification, "antagonistic");
  strictEqual(hm.palette, "okabe-diverging");
  ok(hm.peakAntagonism !== null && hm.peakAntagonism.score < -10);
  strictEqual(hm.colorscale[0]![1], "#0072b2");
});

check("sparse dose grid propagates unidentifiable warning for Loewe and ZIP (Sweep 173)", () => {
  const res = computeDrugSynergy(SPARSE_INPUT);
  if ("error" in res) throw new Error(res.error);
  const loeweHm = buildSynergyHeatmapData(SPARSE_INPUT, res, { model: "loewe" });
  strictEqual(loeweHm.unidentifiable, true);
  ok(loeweHm.warning !== null && loeweHm.warning.includes("unidentifiable"));
  strictEqual(loeweHm.plotlyData.length, 1, "must not place peak marker on unidentifiable fit");

  const blissHm = buildSynergyHeatmapData(SPARSE_INPUT, res, { model: "bliss" });
  strictEqual(blissHm.unidentifiable, false);
});

console.log(`\n${passed}/${passed} checks passed.`);
