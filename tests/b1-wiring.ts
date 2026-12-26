/// <reference types="node" />
// Sweep 173 B1 wiring: plate multi-grid + plate-map import entry points,
// the xlsx multi-sheet picker, and office relink manifest emission +
// inspect/relink actions — the libraries shipped tested but unwired.
import { deepStrictEqual, ok, rejects, strictEqual } from "node:assert/strict";
import JSZip from "jszip";
import { computeImport, defaultImportChoices, type ImportOffer } from "../src/lib/import-choices";
import { importTabularFile, importTabularFileMulti } from "../src/lib/tabular-import";
import { buildOfficeDocument } from "../src/lib/office-export";
import { inspectOfficeDocument, updateOfficeDocumentGraphs } from "../src/lib/office-relink";
import { executeInspectOffice, executeRelinkOffice } from "../src/store/mcp-export";

let checks = 0;
let failures = 0;
const check = async (name: string, fn: () => Promise<void> | void) => {
  checks++;
  try {
    await fn();
    console.log(`ok   ${name}`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};

const PLATE_CSV = [
  "Wavelength: 450 nm",
  ",1,2,3,4",
  "A,0.08,0.10,0.20,0.22",
  "B,0.60,0.62,1.30,1.34",
  "C,0.50,0.52,1.02,1.06",
  "",
  "Wavelength: 570 nm",
  ",1,2,3,4",
  "A,0.03,0.03,0.03,0.03",
  "B,0.03,0.03,0.03,0.03",
  "C,0.03,0.03,0.03,0.03",
].join("\n");

const MAP_CSV = [
  ",1,2,3,4",
  "A,Blank,Blank,Std:0,Std:0",
  "B,Std:10,Std:10,Std:100,Std:100",
  "C,DrugA:10,DrugA:10,DrugA:100,DrugA:100",
].join("\n");

const offer = (patch: Partial<ImportOffer>): ImportOffer => ({
  name: "plate.csv",
  path: null,
  text: PLATE_CSV,
  xlsxRows: null,
  sheetName: null,
  otherSheets: [],
  ...patch,
});

await check("dialog computeImport: multi-grid plate imports every read with Net columns", () => {
  const choices = defaultImportChoices();
  choices.plate.subtractGridIndex = 1;
  const computed = computeImport(offer({}), choices);
  strictEqual(computed.rows[0]!.length, 4); // Well, 450, 570, Net
  ok(computed.rows[0]![3]!.startsWith("Net ("), computed.rows[0]!.join("|"));
  strictEqual(computed.rows.length, 13);
  ok(computed.notes.some((n) => n.includes("2 microplate grids")));
});

await check("dialog computeImport: multiGrid off keeps the first grid only", () => {
  const choices = defaultImportChoices();
  choices.plate.multiGrid = false;
  const computed = computeImport(offer({}), choices);
  strictEqual(computed.rows[0]!.length, 2);
  ok(computed.notes.some((n) => n.includes("only the first was imported")));
});

await check("dialog computeImport: attached plate map pivots to an XY table", () => {
  const choices = defaultImportChoices();
  choices.plate.mapText = MAP_CSV;
  choices.plate.mapName = "map.csv";
  choices.plate.subtractGridIndex = 1;
  const computed = computeImport(offer({}), choices);
  strictEqual(computed.tableData?.tableType, "xy");
  strictEqual(computed.tableData?.data.rows.length, 3);
  ok(computed.notes.some((n) => n.includes("plate map")));
});

await check("dialog computeImport: a bad plate map fails loud", () => {
  const choices = defaultImportChoices();
  choices.plate.mapText = "not,a,map\n1,2,3";
  choices.plate.mapName = "map.csv";
  let message = "";
  try {
    computeImport(offer({}), choices);
  } catch (err) {
    message = err instanceof Error ? err.message : String(err);
  }
  ok(message.includes("plate map"), message);
});

await check("dialog computeImport: sheet picker makes one table per selected sheet", () => {
  const choices = defaultImportChoices();
  choices.xlsx.selectedSheets = ["S2", "S1"];
  const computed = computeImport(
    offer({
      name: "book.xlsx",
      text: null,
      xlsxRows: [["a"], ["1"]],
      sheetName: "S1",
      otherSheets: ["S2"],
      xlsxSheets: [
        { name: "S1", rows: [["a"], ["1"]] },
        { name: "S2", rows: [["b"], ["2"]] },
      ],
    }),
    choices,
  );
  // Workbook order wins over selection order.
  deepStrictEqual(computed.rows, [["a"], ["1"]]);
  strictEqual(computed.extraTables?.length, 1);
  strictEqual(computed.extraTables![0]!.name, "S2");
  deepStrictEqual(computed.extraTables![0]!.rows, [["b"], ["2"]]);
});

const makeXlsx = async (): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/><sheet name="S2" sheetId="2" r:id="rId2"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Target="worksheets/sheet2.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>a</t></is></c></row><row r="2"><c r="A2"><v>1</v></c></row></sheetData></worksheet>`);
  zip.file("xl/worksheets/sheet2.xml", `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>b</t></is></c></row><row r="2"><c r="A2"><v>2</v></c></row></sheetData></worksheet>`);
  return zip.generateAsync({ type: "uint8array" });
};

await check("one-shot import: sheets option imports several tables", async () => {
  const bytes = await makeXlsx();
  const multi = await importTabularFileMulti("book.xlsx", bytes, undefined, false, { sheets: ["S1", "S2"] });
  strictEqual(multi.tables.length, 2);
  strictEqual(multi.tables[1]!.suggestedName, "S2");
  const single = await importTabularFile("book.xlsx", bytes);
  ok(single.notes.some((n) => n.includes("pass sheets to import them")), single.notes.join(" | "));
});

await check("one-shot import: plate map + multi-grid options", async () => {
  const merged = await importTabularFile("plate.csv", PLATE_CSV, undefined, false, {
    plateMapText: MAP_CSV,
    plateMapName: "map.csv",
    plateSubtractGridIndex: 1,
  });
  strictEqual(merged.tableType, "xy");
  const multi = await importTabularFile("plate.csv", PLATE_CSV, undefined, false, {
    plateSubtractGridIndex: 1,
  });
  strictEqual(multi.data.columns.length, 4);
  await rejects(
    importTabularFile("plain.csv", "a,b\n1,2", undefined, false, { plateMapText: MAP_CSV }),
    /no microplate grid/,
  );
});

// Real PNG chunk stream (IHDR/tEXt/IDAT/IEND with CRCs): assertPng
// walks it since sweep 175 D6; the tag rides the tEXt chunk.
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
const pngChunk = (type: string, data: number[]): number[] => {
  const body = [...type].map((ch) => ch.charCodeAt(0)).concat(data);
  const crc = crc32(new Uint8Array(body));
  return [
    (data.length >>> 24) & 0xff, (data.length >>> 16) & 0xff, (data.length >>> 8) & 0xff, data.length & 0xff,
    ...body,
    (crc >>> 24) & 0xff, (crc >>> 16) & 0xff, (crc >>> 8) & 0xff, crc & 0xff,
  ];
};
const makePng = (tag: number): Uint8Array =>
  new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ...pngChunk("IHDR", [0, 0, 0, 100, 0, 0, 0, 80, 8, 6, 0, 0, 0]),
    ...pngChunk("tEXt", [0x74, 0x61, 0x67, 0, tag]),
    ...pngChunk("IDAT", [0x78, 0x01, 0x01, 0x01, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x01, 0x00, 0x01]),
    ...pngChunk("IEND", []),
  ]);

await check("office picture send now emits the relink manifest (no project snapshot)", async () => {
  const docx = await buildOfficeDocument("word", {
    png: makePng(1),
    title: "Figure 1",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "picture",
    graphId: "graph-abc",
  });
  const info = await inspectOfficeDocument(docx);
  ok(info.manifest, "manifest present");
  strictEqual(info.manifest!.graphs[0]!.graphId, "graph-abc");
  strictEqual(info.hasEmbeddedProject, false);
  const updated = await updateOfficeDocumentGraphs(docx, [{ graphId: "graph-abc", png: makePng(2) }]);
  strictEqual(updated.updatedCount, 1);
});

await check("office link send carries no manifest entry (no media part to update)", async () => {
  const docx = await buildOfficeDocument("word", {
    png: makePng(1),
    title: "Figure 1",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "link",
    graphId: "graph-abc",
  });
  const info = await inspectOfficeDocument(docx);
  strictEqual(info.manifest, null);
});

await check("inspect/relink executors: manifest read-back and loud refusals", async () => {
  const docx = await buildOfficeDocument("powerpoint", {
    png: makePng(1),
    title: "Figure 1",
    widthPx: 600,
    heightPx: 400,
    dpi: 300,
    insert: "picture",
    graphId: "graph-abc",
  });
  const deps = {
    getState: () => ({ nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null }),
    io: {
      writeFile: async () => undefined,
      readFileBytes: async () => docx,
    },
  };
  const job = { id: "j1", project_id: "project-1", action: "inspect-office", args: { path: "/tmp/deck.pptx" } };
  const inspected = await executeInspectOffice(job as never, deps as never);
  strictEqual(inspected.result.has_manifest, true);
  strictEqual((inspected.result.graphs as { graph_id?: string }[])[0]!.graph_id, "graph-abc");
  // The graph is not in this (empty) project: relink refuses, naming it.
  await rejects(
    executeRelinkOffice({ ...job, action: "relink-office" } as never, deps as never),
    /graph-abc/,
  );
});

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) process.exit(1);
