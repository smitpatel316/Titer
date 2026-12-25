/// <reference types="node" />
// D4-3 regression tests: multi-sheet Excel (.xlsx) import helpers.
// Run: node --import tsx tests/xlsx-multisheet.ts
import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import {
  listXlsxSheets,
  parseXlsx,
  parseXlsxSheet,
  parseXlsxSheets,
} from "../src/lib/tabular-import";

async function makeMultiSheetWorkbook(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Plate 1 &amp; 2" sheetId="1" r:id="rId1"/>
    <sheet name="Metadata" sheetId="2" r:id="rId2"/>
    <sheet name="Empty" sheetId="3" r:id="rId3"/>
  </sheets>
</workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Target="worksheets/sheet3.xml"/>
</Relationships>`,
  );
  zip.file(
    "xl/sharedStrings.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
  <si><t>Dose</t></si>
  <si><t>Signal</t></si>
  <si><t>Date</t></si>
  <si><t>Operator</t></si>
</sst>`,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cellXfs count="2">
    <xf numFmtId="0"/>
    <xf numFmtId="14"/>
  </cellXfs>
</styleSheet>`,
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>
    <row r="2"><c r="A2"><v>10</v></c><c r="B2"><v>42.5</v></c></row>
  </sheetData>
</worksheet>`,
  );
  zip.file(
    "xl/worksheets/sheet2.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1"><c r="A1" t="s"><v>2</v></c><c r="B1" t="s"><v>3</v></c></row>
    <row r="2"><c r="A2" s="1"><v>46031</v></c><c r="B2" t="inlineStr"><is><t>Alice</t></is></c></row>
    <row r="3"><c r="A3"><f>1+1</f><v>2</v></c><c r="B3"><f>2+2</f></c></row>
  </sheetData>
</worksheet>`,
  );
  zip.file(
    "xl/worksheets/sheet3.xml",
    `<?xml version="1.0" encoding="UTF-8"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData/>
</worksheet>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}

let passed = 0;
const check = async (name: string, fn: () => Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};

const bytes = await makeMultiSheetWorkbook();

await check("listXlsxSheets decodes entity-escaped sheet names in order", async () => {
  const names = await listXlsxSheets(bytes);
  deepStrictEqual(names, ["Plate 1 & 2", "Metadata", "Empty"]);
});

await check("parseXlsx remains backwards compatible for sheet 0", async () => {
  const res = await parseXlsx(bytes);
  strictEqual(res.sheet.name, "Plate 1 & 2");
  deepStrictEqual(res.otherSheets, ["Metadata", "Empty"]);
  deepStrictEqual(res.sheet.rows, [
    ["Dose", "Signal"],
    ["10", "42.5"],
  ]);
});

await check("parseXlsxSheet reads by exact name and 0-based index", async () => {
  const byName = await parseXlsxSheet(bytes, "Metadata");
  strictEqual(byName.sheet.name, "Metadata");
  deepStrictEqual(byName.allSheets, ["Plate 1 & 2", "Metadata", "Empty"]);
  strictEqual(byName.sheet.rows[0]![0], "Date");
  strictEqual(byName.sheet.rows[1]![1], "Alice");
  strictEqual(byName.sheet.rows[2]![0], "2");
  strictEqual(byName.sheet.rows[2]![1], "");
  ok(byName.notes.some((n) => n.includes("no cached value")));

  const byIdx = await parseXlsxSheet(bytes, 2);
  strictEqual(byIdx.sheet.name, "Empty");
  deepStrictEqual(byIdx.sheet.rows, []);
});

await check("parseXlsxSheet throws clearly on missing name or out-of-range index", async () => {
  await rejects(() => parseXlsxSheet(bytes, "Nope"), /Available sheets: Plate 1 & 2, Metadata, Empty/);
  await rejects(() => parseXlsxSheet(bytes, 9), /out of range/);
});

await check("parseXlsxSheets reads all or selected subset in workbook order", async () => {
  const all = await parseXlsxSheets(bytes);
  deepStrictEqual(all.sheets.map((s) => s.name), ["Plate 1 & 2", "Metadata", "Empty"]);
  deepStrictEqual(all.skipped, []);

  const sub = await parseXlsxSheets(bytes, ["Metadata", "Missing", "Plate 1 & 2"]);
  deepStrictEqual(sub.sheets.map((s) => s.name), ["Plate 1 & 2", "Metadata"]);
  deepStrictEqual(sub.skipped, ["Missing"]);
  ok(sub.notes.some((n) => n.startsWith("[Metadata]")));
});

console.log(`\n${passed}/${passed} checks passed.`);
