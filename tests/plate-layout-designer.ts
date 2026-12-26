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


check("sweep-176 B10: exclusion clears assignments, role change clears conc, fill params validated", () => {
  const filled = fillSerialDilutionStandards(createPlateLayout(96, false), {
    startRow: 0,
    startCol: 0,
    direction: "row",
    topConc: 1000,
    foldDilution: 2,
    steps: 4,
    replicates: 2,
  });
  assert.ok(!("error" in filled));
  if ("error" in filled) return;

  const excluded = toggleEdgeExclusion(filled, true);
  const a1 = excluded.wells.find((w) => w.id === "A1")!;
  assert.equal(a1.excluded, true);
  assert.equal(a1.role, "empty");
  assert.equal(a1.concentration, null);
  assert.equal(a1.replicate, null);
  const counts = summarizePlateLayout(excluded);
  // Only B2..B4 standards survive exclusion (A row + B1 are edge wells).
  assert.equal(counts.standard, 3);
  assert.equal(counts.excluded, 36);
  assert.equal(
    counts.empty + counts.blank + counts["pos-ctrl"] + counts["neg-ctrl"] +
      counts.standard + counts.sample + counts.excluded,
    96,
  );
  const tbl = plateLayoutToTableData(excluded);
  const a1Row = tbl.rows.find((r) => r[0] === "A1")!;
  assert.equal(a1Row[3], "empty");
  assert.equal(a1Row[5], "");

  // standard -> blank clears concentration/replicate; same-role keeps them.
  const blanked = assignWellRole(filled, ["A1"], "blank", "Buffer");
  const blankA1 = blanked.wells.find((w) => w.id === "A1")!;
  assert.equal(blankA1.concentration, null);
  assert.equal(blankA1.replicate, null);
  const relabelled = assignWellRole(filled, ["A1"], "standard", "Std1");
  assert.equal(relabelled.wells.find((w) => w.id === "A1")!.concentration, 1000);

  const base = createPlateLayout(96, false);
  for (const opts of [
    { startRow: 0, startCol: 0, direction: "row" as const, topConc: 100, foldDilution: 2, steps: NaN, replicates: 1 },
    { startRow: 0, startCol: 0.5, direction: "row" as const, topConc: 100, foldDilution: 2, steps: 2, replicates: 1 },
    { startRow: 0, startCol: 0, direction: "row" as const, topConc: 100, foldDilution: 2, steps: 2, replicates: 1.5 },
    { startRow: 1.5, startCol: 0, direction: "col" as const, topConc: 100, foldDilution: 2, steps: 2, replicates: 1 },
  ]) {
    assert.ok("error" in fillSerialDilutionStandards(base, opts), JSON.stringify(opts));
  }
  // Filling onto excluded edge wells is refused, not silently excluded.
  assert.ok(
    "error" in
      fillSerialDilutionStandards(createPlateLayout(96, true), {
        startRow: 0,
        startCol: 0,
        direction: "row",
        topConc: 100,
        foldDilution: 2,
        steps: 2,
        replicates: 1,
      }),
  );
});

console.log(`\n${passed}/3 checks passed.`);
