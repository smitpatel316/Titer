/// <reference types="node" />
// Roadmap D4-2 regression suite: multi-grid 96/384-well microplate detection,
// dual-wavelength reference subtraction, kinetic timepoints, plate-map parsing,
// blank subtraction, and XY / Grouped pivoting.
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { applyMultiGridPlateToRows, detectAllPlateGrids } from "../src/lib/plate-reader";
import { mergePlateWithMap, parsePlateMapGrid } from "../src/lib/plate-map";

let checks = 0;
let failures = 0;
const check = (name: string, fn: () => void) => {
  checks++;
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const close = (got: number, want: number, tol: number, label: string) =>
  ok(Math.abs(got - want) <= tol, `${label}: got ${got}, want ${want} ± ${tol}`);

function makePlateGrid(title: string, wavelength: string | null, rowCount: number, colCount: number, fn: (r: number, c: number) => string): string[][] {
  const out: string[][] = [[title]];
  if (wavelength) out.push([`Wavelength: ${wavelength}`]);
  out.push(["", ...Array.from({ length: colCount }, (_, i) => String(i + 1))]);
  for (let r = 0; r < rowCount; r++) {
    const letter = String.fromCharCode(65 + r);
    out.push([letter, ...Array.from({ length: colCount }, (_, c) => fn(r, c))]);
  }
  return out;
}

check("detectAllPlateGrids finds dual-wavelength 96-well grids", () => {
  const g1 = makePlateGrid("Read 450", "450 nm", 8, 12, (r, c) => (0.1 * (r + 1) + 0.05 * c).toFixed(3));
  const g2 = makePlateGrid("Read 570", "570 nm", 8, 12, () => "0.040");
  const rows = [...g1, [""], ...g2];
  const grids = detectAllPlateGrids(rows);
  strictEqual(grids.length, 2);
  strictEqual(grids[0]!.rowLetters.length, 8);
  strictEqual(grids[0]!.columns.length, 12);
  strictEqual(grids[0]!.label, "Absorbance (450 nm)");
  strictEqual(grids[1]!.label, "Absorbance (570 nm)");

  const mapped = applyMultiGridPlateToRows(rows, { subtractGridIndex: 1 });
  strictEqual(mapped.rows.length, 97); // header + 96 wells
  deepStrictEqual(mapped.rows[0], [
    "Well",
    "Absorbance (450 nm)",
    "Absorbance (570 nm)",
    "Net (Absorbance (450 nm) - Absorbance (570 nm))",
  ]);
  strictEqual(mapped.rows[1]![0], "A1");
  close(Number(mapped.rows[1]![3]), 0.1 - 0.04, 1e-9, "A1 net OD");
  strictEqual(mapped.rows[96]![0], "H12");
  close(Number(mapped.rows[96]![3]), 0.8 + 0.55 - 0.04, 1e-9, "H12 net OD");
});

check("detectAllPlateGrids handles 384-well (16x24, A-P) plates", () => {
  const rows = makePlateGrid("384 Endpoint", null, 16, 24, (r, c) => String(r * 24 + c + 1));
  const grids = detectAllPlateGrids(rows);
  strictEqual(grids.length, 1);
  strictEqual(grids[0]!.rowLetters.length, 16);
  strictEqual(grids[0]!.rowLetters[15], "P");
  strictEqual(grids[0]!.columns.length, 24);
  const mapped = applyMultiGridPlateToRows(rows);
  strictEqual(mapped.rows.length, 385);
  deepStrictEqual(mapped.rows[1], ["A1", "1"]);
  deepStrictEqual(mapped.rows[384], ["P24", "384"]);
});

check("detectAllPlateGrids handles 4-timepoint kinetic run with duplicate labels", () => {
  const rows = [
    ...makePlateGrid("Kinetic", null, 3, 4, () => "1.0"),
    [""],
    ...makePlateGrid("Kinetic", null, 3, 4, () => "2.0"),
    [""],
    ...makePlateGrid("Kinetic", null, 3, 4, () => "3.0"),
    [""],
    ...makePlateGrid("Kinetic", null, 3, 4, () => "4.0"),
  ];
  const mapped = applyMultiGridPlateToRows(rows);
  deepStrictEqual(mapped.rows[0], ["Well", "Kinetic", "Kinetic (2)", "Kinetic (3)", "Kinetic (4)"]);
  strictEqual(mapped.rows.length, 13);
  deepStrictEqual(mapped.rows[1], ["A1", "1.0", "2.0", "3.0", "4.0"]);
});

check("parsePlateMapGrid + mergePlateWithMap pivots ELISA dose-response to XY with blank subtraction", () => {
  const mapRows = [
    ["", "1", "2", "3", "4"],
    ["A", "Blank", "Blank", "Std:0", "Std:0"],
    ["B", "Std:10", "Std:10", "Std:100", "Std:100"],
    ["C", "DrugA:10", "DrugA:10", "DrugA:100", "DrugA:100"],
  ];
  const plateRows = [
    ["ELISA Read"],
    ["Wavelength: 450 nm"],
    ["", "1", "2", "3", "4"],
    ["A", "0.050", "0.070", "0.160", "0.180"],
    ["B", "0.560", "0.580", "1.260", "1.300"],
    ["C", "0.460", "0.440", "0.960", "1.000"],
  ];
  const map = parsePlateMapGrid(mapRows);
  strictEqual(map.wells["A1"]?.role, "blank");
  strictEqual(map.wells["B1"]?.role, "standard");
  strictEqual(map.wells["B1"]?.concentration, 10);
  strictEqual(map.wells["C3"]?.group, "DrugA");

  const merged = mergePlateWithMap(plateRows, map, { outputType: "xy" });
  strictEqual(merged.tableType, "xy");
  strictEqual(merged.blankCount, 2);
  close(merged.blankMean!, 0.06, 1e-12, "mean blank");
  deepStrictEqual(merged.data.columns, ["Title", "X", "Std_1", "Std_2", "DrugA_1", "DrugA_2"]);
  strictEqual(merged.data.rows.length, 3); // 0, 10, 100
  close(Number(merged.data.rows[0]![1]), 0, 1e-12, "conc 0");
  close(Number(merged.data.rows[0]![2]), 0.10, 1e-12, "Std 0 rep1 minus blank");
  close(Number(merged.data.rows[1]![1]), 10, 1e-12, "conc 10");
  close(Number(merged.data.rows[1]![4]), 0.40, 1e-12, "DrugA 10 rep1 minus blank");
  close(Number(merged.data.rows[2]![1]), 100, 1e-12, "conc 100");
  close(Number(merged.data.rows[2]![5]), 0.94, 1e-12, "DrugA 100 rep2 minus blank");
});

check("mergePlateWithMap supports reference subtraction + grouped output + separate conc grid", () => {
  const mapRows = [
    ["", "1", "2", "3", "4"],
    ["A", "Blank", "Blank", "Ctrl", "Ctrl"],
    ["B", "Treated", "Treated", "Ctrl", "Ctrl"],
    ["C", "Treated", "Treated", "Ctrl", "Ctrl"],
  ];
  const g1 = makePlateGrid("OD450", "450 nm", 3, 4, (r, c) => (r === 0 && c < 2 ? "0.10" : c < 2 ? "0.80" : "0.40"));
  const g2 = makePlateGrid("OD570", "570 nm", 3, 4, () => "0.05");
  const merged = mergePlateWithMap([...g1, [""], ...g2], parsePlateMapGrid(mapRows), {
    subtractGridIndex: 1,
    outputType: "grouped",
  });
  strictEqual(merged.tableType, "grouped");
  close(merged.blankMean!, 0.05, 1e-12, "ref-subtracted blank mean");
  ok(merged.notes.some((n) => n.includes("Subtracted reference grid")));
  strictEqual(merged.data.columns.length, 1 + 2 * 6); // Title + 2 groups * maxRep=6
  close(Number(merged.data.rows[0]![1]), 0.30, 1e-12, "Ctrl net - blank");
});

check("mergePlateWithMap refuses invalid inputs loudly", () => {
  throws(() => parsePlateMapGrid([["a", "b"], ["c", "d"]]), /plate column header/);
  throws(() => mergePlateWithMap([["a", "b"]], parsePlateMapGrid([
    ["", "1", "2", "3", "4"],
    ["A", "Blank", "Ctrl", "Ctrl", "Ctrl"],
    ["B", "Ctrl", "Ctrl", "Ctrl", "Ctrl"],
    ["C", "Ctrl", "Ctrl", "Ctrl", "Ctrl"],
  ])), /No microplate grid/);
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
