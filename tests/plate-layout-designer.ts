import assert from "node:assert/strict";
import {
  assignWellRole,
  createPlateLayout,
  fillSerialDilutionStandards,
  plateLayoutToTableData,
  summarizePlateLayout,
  toggleEdgeExclusion,
} from "../src/lib/plate-layout-designer";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  console.log(`ok   ${name}`);
  passed++;
}

check("creates 96 and 384-well plates and toggles edge-well exclusions accurately", () => {
  const p96 = createPlateLayout(96, false);
  assert.equal(p96.wells.length, 96);
  const p96Excl = toggleEdgeExclusion(p96, true);
  assert.equal(summarizePlateLayout(p96Excl).excluded, 36); // 96 - 6*10 = 36

  const p384 = createPlateLayout(384, true);
  assert.equal(p384.wells.length, 384);
  assert.equal(summarizePlateLayout(p384).excluded, 76); // 384 - 14*22 = 76
});

check("fills serial-dilution standards, assigns controls, and exports TableData", () => {
  let layout = createPlateLayout(96, false);
  const filled = fillSerialDilutionStandards(layout, {
    startRow: 0,
    startCol: 0,
    direction: "row",
    topConc: 1000,
    foldDilution: 2,
    steps: 4,
    replicates: 2,
  });
  assert.ok(!("error" in filled));
  layout = assignWellRole(filled, ["H11", "H12"], "blank", "Buffer");
  const counts = summarizePlateLayout(layout);
  assert.equal(counts.standard, 8);
  assert.equal(counts.blank, 2);

  const a1 = layout.wells.find((w) => w.id === "A1")!;
  const b4 = layout.wells.find((w) => w.id === "B4")!;
  assert.equal(a1.concentration, 1000);
  assert.equal(b4.concentration, 125);

  const tbl = plateLayoutToTableData(layout);
  assert.equal(tbl.columns.length, 8);
  assert.equal(tbl.rows.length, 96);

  assert.ok(
    "error" in
      fillSerialDilutionStandards(layout, {
        startRow: 0,
        startCol: 10,
        direction: "row",
        topConc: 100,
        foldDilution: 2,
        steps: 5,
        replicates: 1,
      }),
  );
});

console.log(`\n${passed}/2 checks passed.`);
