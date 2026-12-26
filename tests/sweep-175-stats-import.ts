/// <reference types="node" />
// Sweep 175 lane A pins: stats/import fixes A1-A13. Written UNRUN in
// the sweep lane (no test runs there); the gate runs them.
// Run: node --import tsx tests/sweep-175-stats-import.ts
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { importTabularFileMulti } from "../src/lib/tabular-import";
import { computeImport, defaultImportChoices, type ImportOffer } from "../src/lib/import-choices";
import { parseDelimitedText } from "../src/components/plate-import-dialog";
import { applyMultiGridPlateToRows, plateRowLabel } from "../src/lib/plate-reader";
import { computeSpilloverFromControls } from "../src/flow/comp-controls";
import { adaptMvToSurvivalTable, adaptMvToXyTable } from "../src/stats/multiple/mv-adapter";

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");

// A1: omitted sheets imports the first sheet only, note says so.
await check("A1 importTabularFileMulti omitted sheets = first only", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="One" sheetId="1" r:id="rId1"/><sheet name="Two" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
  );
  const sheet = (v: number) =>
    `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>${v}</v></c></row></sheetData></worksheet>`;
  zip.file("xl/worksheets/sheet1.xml", sheet(1));
  zip.file("xl/worksheets/sheet2.xml", sheet(2));
  const bytes = await zip.generateAsync({ type: "uint8array" });
  const one = await importTabularFileMulti("book.xlsx", bytes);
  strictEqual(one.tables.length, 1);
  ok(one.notes.some((n) => n.includes("not imported")));
  const both = await importTabularFileMulti("book.xlsx", bytes, undefined, false, {
    sheets: ["One", "Two"],
  });
  strictEqual(both.tables.length, 2);
});

// A2/A4/A7/A8/A12 source pins (R string / React / store surfaces).
await check("A2 non-estimable posthoc contrast is NA, not zero", () => {
  const src = read("../src/stats/mixed/mixed-effects.ts");
  ok(src.includes("estimable<<-FALSE"));
  ok(src.includes("est<-if(estimable)sum(L*fe) else NA_real_"));
});
await check("A4 FlowCompDialog resets on open and blocks error QC", () => {
  const src = read("../src/flow/flow-comp-dialog.tsx");
  ok(src.includes("propsSignature"));
  ok(src.includes("disabled={!report.invertible || hasError || hasInvalidCell}"));
});
await check("A7 document-import parses first sheet only up front", () => {
  const src = read("../src/store/document-import.ts");
  ok(src.includes("sheetNames = await listXlsxSheets(content)"));
  ok(src.includes("xlsxBytes: content"));
  ok(!src.includes("parsed = await parseXlsxSheets(content);"));
});
await check("A8 import-dialog preview errors + validated loaded.plate", () => {
  const src = read("../src/views/tables/import-dialog.tsx");
  ok(src.includes("no microplate grid was detected"));
  ok(src.includes("merges with one sheet at a time"));
  ok(src.includes("typeof loaded.plate?.gridIndex"));
});
await check("A12 office update with updatedCount 0 does not write", () => {
  const src = read("../src/store/document-import.ts");
  const guard = src.indexOf("updated.updatedCount === 0");
  const write = src.indexOf("await native.writeFile(path, updated.bytes)");
  ok(guard >= 0 && write > guard);
});

// A5: TSV title line + quoted CSV.
await check("A5 parseDelimitedText detects TSV past a title line, honours quotes", () => {
  deepStrictEqual(parseDelimitedText("My Plate\nA\t1\t2\nB\t3\t4"), [
    ["My Plate"],
    ["A", "1", "2"],
    ["B", "3", "4"],
  ]);
  deepStrictEqual(parseDelimitedText('A,"x,y",1\nB,"z",2'), [
    ["A", "x,y", "1"],
    ["B", "z", "2"],
  ]);
});

// A6: extra-sheet info drop, partial selection, plate map under FlowJo.
await check("A6 computeImport surfaces drops and refuses ignored plate map", () => {
  const choices = defaultImportChoices();
  choices.info.infoMode = "section";
  choices.xlsx.selectedSheets = ["One", "Two", "Nope"];
  const offer: ImportOffer = {
    name: "book.xlsx",
    path: null,
    text: null,
    xlsxRows: [["X"], ["1"]],
    sheetName: "One",
    otherSheets: ["Two"],
    xlsxSheets: [
      { name: "One", rows: [["X"], ["1"]] },
      { name: "Two", rows: [["<Info>"], ["Batch", "B7"], ["</Info>"], ["Y"], ["2"]] },
    ],
  };
  const computed = computeImport(offer, choices);
  ok(computed.notes.some((n) => n.includes("Nope") && n.includes("not imported")));
  ok(computed.notes.some((n) => n.includes("Two") && n.includes("info constant")));
  const fj = defaultImportChoices();
  fj.flowJo.enabled = true;
  fj.plate.mapText = ",1\nA,Blank";
  throws(
    () =>
      computeImport(
        { name: "f.csv", path: null, text: "a,b\n1,2", xlsxRows: null, sheetName: null, otherSheets: [] },
        fj,
      ),
    /plate map would be ignored/,
  );
  const empty = defaultImportChoices();
  empty.xlsx.selectedSheets = [];
  throws(() => computeImport(offer, empty), /No sheets were selected/);
});

// A9: differing geometries — blanks only where a grid has the well.
await check("A9 multi-grid notes count real blanks, name both geometries", () => {
  const grid = (title: string, rows: number, cols: number, blankFirst = false) => {
    const out: string[][] = [[title], ["", ...Array.from({ length: cols }, (_, i) => String(i + 1))]];
    for (let r = 0; r < rows; r++)
      out.push([
        plateRowLabel(r),
        ...Array.from({ length: cols }, (_, c) => (blankFirst && r === 0 && c === 0 ? "" : "1")),
      ]);
    return out;
  };
  const mapped = applyMultiGridPlateToRows([...grid("Small", 3, 4, true), [""], ...grid("Big", 4, 6)]);
  ok(mapped.notes.some((n) => n.includes("3 rows × 4 columns") && n.includes("4 rows × 6 columns")));
  ok(mapped.notes.some((n) => n.startsWith("1 blank well reading")));
});

// A10: duplicate single-stain tube refused.
await check("A10 duplicate comp-control tube is an error", () => {
  const tube = (fluorochrome: string) => ({
    fluorochrome,
    channels: { A: [1, 2, 3, 4], B: [1, 2, 3, 4] },
  });
  const res = computeSpilloverFromControls([tube("A"), tube("A"), tube("B")], {
    fluorochromes: ["A", "B"],
  });
  ok("error" in res && res.error.includes("Duplicate"));
});

// A11: Title role refused for XY x and survival time.
await check("A11 mv-adapter refuses Title x/time roles", () => {
  const data = {
    columns: ["Title", "Y", "Event"],
    rows: [["1", "2", "1"]],
  };
  const xy = adaptMvToXyTable(data, { x: "Title", y: "Y" });
  ok("error" in xy && xy.error.includes("Title"));
  const surv = adaptMvToSurvivalTable(data, { time: "Title", event: "Event" });
  ok("error" in surv && surv.error.includes("Title"));
});

console.log(`sweep-175-stats-import: ${passed} pins passed`);
