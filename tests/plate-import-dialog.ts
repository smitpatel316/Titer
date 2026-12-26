/// <reference types="node" />
// D4-2b regression tests: pure preview helper behind PlateImportDialog.
// Run: node --import tsx tests/plate-import-dialog.ts
import { ok, strictEqual } from "node:assert/strict";
import {
  computePlateImportPreview,
  EXAMPLE_96_MAP,
  EXAMPLE_96_READER,
} from "../src/components/plate-import-dialog";

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("dual-wavelength OD450 - OD570 subtraction and blank subtraction emit clean XY table", () => {
  const noRef = computePlateImportPreview({
    readerText: EXAMPLE_96_READER,
    mapText: EXAMPLE_96_MAP,
    gridIndex: 0,
    referenceGridIndex: null,
    subtractBlanks: true,
    outputType: "xy",
  });
  strictEqual(noRef.error, null);
  strictEqual(noRef.grids.length, 2);
  ok(noRef.merged !== null);
  strictEqual(noRef.merged.tableType, "xy");
  ok(noRef.merged.blankMean !== null && noRef.merged.blankMean > 0.08);

  const withRef = computePlateImportPreview({
    readerText: EXAMPLE_96_READER,
    mapText: EXAMPLE_96_MAP,
    gridIndex: 0,
    referenceGridIndex: 1,
    subtractBlanks: true,
    outputType: "xy",
  });
  strictEqual(withRef.error, null);
  ok(withRef.merged !== null);
  ok(withRef.merged.blankMean !== null && withRef.merged.blankMean < noRef.merged.blankMean!);
  ok(withRef.merged.notes.some((n) => n.includes("OD570")));
});

check("blank subtraction toggle and grouped output mode work cleanly", () => {
  const raw = computePlateImportPreview({
    readerText: EXAMPLE_96_READER,
    mapText: EXAMPLE_96_MAP,
    subtractBlanks: false,
    outputType: "grouped",
  });
  strictEqual(raw.error, null);
  ok(raw.merged !== null);
  strictEqual(raw.merged.tableType, "grouped");
  ok(!raw.merged.notes.some((n) => n.includes("Subtracted mean Blank")));
});

check("malformed plate map reports actionable error without throwing", () => {
  const res = computePlateImportPreview({
    readerText: EXAMPLE_96_READER,
    mapText: "not,a,plate,map\nhello,world",
  });
  strictEqual(res.merged, null);
  ok(res.error !== null && res.error.includes("plate"));
});

check("384-well subplate header (24 columns) parses and merges cleanly", () => {
  const header = "," + Array.from({ length: 24 }, (_, i) => String(i + 1)).join(",");
  const valRow = (lbl: string, offset: number) =>
    `${lbl},` + Array.from({ length: 24 }, (_, i) => (0.05 + offset + i * 0.1).toFixed(2)).join(",");
  const mapRow = (lbl: string) =>
    `${lbl},Blank,Blank,` + Array.from({ length: 22 }, (_, i) => `Std:${i + 1}`).join(",");
  const res = computePlateImportPreview({
    readerText: [header, valRow("A", 0), valRow("B", 0.01), valRow("C", 0.02), valRow("D", 0.03)].join("\n"),
    mapText: [header, mapRow("A"), mapRow("B"), mapRow("C"), mapRow("D")].join("\n"),
    subtractBlanks: true,
  });
  strictEqual(res.error, null);
  ok(res.merged !== null && res.merged.tableType === "xy");
  strictEqual(res.merged.data.rows.length, 22);
});

check("sweep176 C9: reference grid equal to primary is refused, not self-subtracted", () => {
  const res = computePlateImportPreview({
    readerText: EXAMPLE_96_READER,
    mapText: EXAMPLE_96_MAP,
    gridIndex: 0,
    referenceGridIndex: 0,
    subtractBlanks: true,
    outputType: "xy",
  });
  strictEqual(res.merged, null);
  ok(res.error !== null && res.error.includes("same read as the primary"));
});

check("sweep176 C9: over-cap reader text names the size limit instead of an empty preview", () => {
  const res = computePlateImportPreview({
    readerText: "x".repeat(64 * 1024 * 1024 + 1),
    mapText: EXAMPLE_96_MAP,
  });
  strictEqual(res.merged, null);
  ok(res.error !== null && res.error.includes("64 MB"));
});

console.log(`\n${passed}/${passed} checks passed.`);
