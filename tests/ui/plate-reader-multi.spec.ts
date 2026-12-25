import { expect, test } from "./fixtures";
import { applyMultiGridPlateToRows, detectAllPlateGrids } from "../../src/lib/plate-reader";
import { mergePlateWithMap, parsePlateMapGrid } from "../../src/lib/plate-map";

test("multi-grid 96-well plate + plate-map merge produces XY dose-response table", async () => {
  const plateRows = [
    ["ELISA Read"],
    ["Wavelength: 450 nm"],
    ["", "1", "2", "3", "4"],
    ["A", "0.08", "0.10", "0.20", "0.22"],
    ["B", "0.60", "0.62", "1.30", "1.34"],
    ["C", "0.50", "0.52", "1.02", "1.06"],
    [""],
    ["Reference Read"],
    ["Wavelength: 570 nm"],
    ["", "1", "2", "3", "4"],
    ["A", "0.03", "0.03", "0.03", "0.03"],
    ["B", "0.03", "0.03", "0.03", "0.03"],
    ["C", "0.03", "0.03", "0.03", "0.03"],
  ];
  const grids = detectAllPlateGrids(plateRows);
  expect(grids).toHaveLength(2);

  const multi = applyMultiGridPlateToRows(plateRows, { subtractGridIndex: 1 });
  expect(multi.rows).toHaveLength(13);

  const map = parsePlateMapGrid([
    ["", "1", "2", "3", "4"],
    ["A", "Blank", "Blank", "Std:0", "Std:0"],
    ["B", "Std:10", "Std:10", "Std:100", "Std:100"],
    ["C", "DrugA:10", "DrugA:10", "DrugA:100", "DrugA:100"],
  ]);
  const merged = mergePlateWithMap(plateRows, map, { subtractGridIndex: 1, outputType: "xy" });
  expect(merged.tableType).toBe("xy");
  expect(merged.blankMean).toBeCloseTo(0.06, 10);
  expect(merged.data.rows).toHaveLength(3);
  expect(Number(merged.data.rows[2]![4])).toBeCloseTo(0.93, 10);
});

test("B1 wiring: import dialog engine multi-grid + plate-map entry points", async () => {
  const { computeImport, defaultImportChoices } = await import("../../src/lib/import-choices");
  const text = [
    "Wavelength: 450 nm", ",1,2,3,4",
    "A,0.08,0.10,0.20,0.22", "B,0.60,0.62,1.30,1.34", "C,0.50,0.52,1.02,1.06", "",
    "Wavelength: 570 nm", ",1,2,3,4",
    "A,0.03,0.03,0.03,0.03", "B,0.03,0.03,0.03,0.03", "C,0.03,0.03,0.03,0.03",
  ].join("\n");
  const offer = { name: "plate.csv", path: null, text, xlsxRows: null, sheetName: null, otherSheets: [] };
  const multi = computeImport(offer, defaultImportChoices());
  expect(multi.rows).toHaveLength(13);
  expect(multi.rows[0]).toHaveLength(3);
  const choices = defaultImportChoices();
  choices.plate.mapText = [",1,2,3,4", "A,Blank,Blank,Std:0,Std:0", "B,Std:10,Std:10,Std:100,Std:100", "C,DrugA:10,DrugA:10,DrugA:100,DrugA:100"].join("\n");
  choices.plate.mapName = "map.csv";
  const merged = computeImport(offer, choices);
  expect(merged.tableData?.tableType).toBe("xy");
});
