import { expect, test } from "./fixtures";
import JSZip from "jszip";
import { importTabularFileMulti, listXlsxSheets, parseXlsxSheets } from "../../src/lib/tabular-import";

test("multi-sheet xlsx parses selected sheets in browser runtime", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/><sheet name="S2" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`);
  zip.file("xl/worksheets/sheet2.xml", `<worksheet><sheetData><row r="1"><c r="A1"><v>2</v></c></row></sheetData></worksheet>`);
  const bytes = await zip.generateAsync({ type: "uint8array" });

  expect(await listXlsxSheets(bytes)).toEqual(["S1", "S2"]);
  const multi = await parseXlsxSheets(bytes, ["S2", "Ghost"]);
  expect(multi.sheets.map((s) => s.name)).toEqual(["S2"]);
  expect(multi.sheets[0]!.rows).toEqual([["2"]]);
  expect(multi.skipped).toEqual(["Ghost"]);
});

test("B1 wiring: sheets option imports one table per selected sheet", async () => {
  const zip = new JSZip();
  zip.file("xl/workbook.xml", `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/><sheet name="S2" sheetId="2" r:id="rId2"/></sheets></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`);
  zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`);
  zip.file("xl/worksheets/sheet2.xml", `<worksheet><sheetData><row r="1"><c r="A1"><v>2</v></c></row></sheetData></worksheet>`);
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const multi = await importTabularFileMulti("book.xlsx", bytes, undefined, false, { sheets: ["S1", "S2"] });
  expect(multi.tables).toHaveLength(2);
  expect(multi.tables[1]!.suggestedName).toBe("S2");
});
