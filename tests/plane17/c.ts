/// <reference types="node" />
// Round 17 Lane C pins (flow/files/import-export). Standalone:
//   node --import tsx tests/plane17/c.ts
// BUG17-C1 pins FAIL on origin/main 31fd7ca8 (unterminated XML
// constructs in an .xlsx part leaked their trailing markup as phantom
// rows) and pass with the sanitizeXmlPart refusal. The Low88/Low91
// seed pins assert production behaviour the Atlas staging fixtures
// (staging/2.6.4 tests/checks.ts) now check exactly — they pass on
// base production by design; the base failure they record lives in
// the old shared fixture, not in src/. Remaining pins lock verified
// already-fixed OPEN rows (Med3, Low39, Low163, Low164, Low300)
// against regression.
import { ok, strictEqual, deepStrictEqual, rejects } from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { parseXlsx, detectDelimiter, importTabularFile } from "../../src/lib/tabular-import";
import { parsePzfx } from "../../src/lib/pzfx";
import { parseFlowWorkspace } from "../../src/flow/wsp-reader";

let passed = 0;
async function pin(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed++;
  console.log(`ok ${passed} - ${name}`);
}

const xlsx = async (sheetXml: string, sharedStrings?: string): Promise<Uint8Array> => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cellXfs><xf numFmtId="0"/></cellXfs></styleSheet>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  if (sharedStrings !== undefined) zip.file("xl/sharedStrings.xml", sharedStrings);
  return zip.generateAsync({ type: "uint8array" });
};
const sheet = (inner: string) =>
  `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${inner}</sheetData></worksheet>`;
const row = (r: number, v: string) => `<row r="${r}"><c r="A${r}"><v>${v}</v></c></row>`;

// ── BUG17-C1: unterminated constructs refuse, never phantom-read
await pin("xlsx unterminated comment refuses by name (no phantom row)", async () => {
  const xml = sheet(row(1, "1") + `<!-- never closed ` + row(2, "2"));
  await rejects(parseXlsx(await xlsx(xml)), /XML comment.*unterminated/);
});
await pin("xlsx unterminated CDATA refuses by name (no phantom row)", async () => {
  const xml = sheet(row(1, "1") + `<![CDATA[never ` + row(2, "2"));
  await rejects(parseXlsx(await xlsx(xml)), /CDATA.*unterminated/);
});
await pin("xlsx unterminated PI refuses by name (PI-only part)", async () => {
  const xml = sheet(row(1, "1") + `<?pi never ` + row(2, "2"));
  await rejects(parseXlsx(await xlsx(xml)), /processing instruction.*unterminated/);
});
await pin("xlsx unterminated comment in sharedStrings refuses by name", async () => {
  const xml = sheet(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`);
  const ss = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alpha</t></si><!-- never closed`;
  await rejects(parseXlsx(await xlsx(xml, ss)), /XML comment.*unterminated/);
});

// ── Controls: terminated constructs sanitize exactly as before
await pin("xlsx PI holding a comment marker keeps following rows (Low300 lock)", async () => {
  const xml = sheet(row(1, "1") + `<?p <!-- ?>` + row(2, "2") + `<!-- x -->` + row(3, "3"));
  const parsed = await parseXlsx(await xlsx(xml));
  deepStrictEqual(parsed.sheet.rows, [["1"], ["2"], ["3"]]);
});
await pin("xlsx comment holding a cell shape counts no cell (Low164 lock)", async () => {
  const xml = sheet(`<!-- <c/> -->` + row(1, "7"));
  const parsed = await parseXlsx(await xlsx(xml));
  deepStrictEqual(parsed.sheet.rows, [["7"]]);
});
await pin("xlsx CDATA shared string reads its literal text (Low164 lock)", async () => {
  const xml = sheet(`<row r="1"><c r="A1" t="s"><v>0</v></c></row>`);
  const ss = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" uniqueCount="1"><si><t><![CDATA[<si/>]]></t></si></sst>`;
  const parsed = await parseXlsx(await xlsx(xml, ss));
  deepStrictEqual(parsed.sheet.rows, [["<si/>"]]);
});

// ── Seeds (staging-equivalent production pins)
await pin("Low88 production: trailing empty-row note carries the exact count", async () => {
  const trailing = await importTabularFile("x.csv", "Title,A\nr1,1\n\n\n");
  deepStrictEqual(trailing.data.rows, [["r1", "1"]]);
  ok(
    trailing.notes.some((n) => n.includes("2 empty rows were skipped.")),
    `two-empty-rows note missing: ${JSON.stringify(trailing.notes)}`,
  );
  const blank = await importTabularFile("x.csv", "Title,A\nr1,1\n\nr3,3\n");
  ok(
    blank.notes.some((n) => n.includes("1 empty row was skipped.")),
    `one-empty-row note missing: ${JSON.stringify(blank.notes)}`,
  );
});
await pin("Low91 production: non-decimal shared-string refs blank, never truncate to index 2", async () => {
  const xml = sheet(
    `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>7</v></c><c r="C1" t="s"><v>-1</v></c><c r="D1" t="s"><v>abc</v></c><c r="E1" t="s"><v>2.9</v></c><c r="F1" t="s"><v>2abc</v></c></row>`,
  );
  // Three entries: index 2 EXISTS ("Two"), so a truncating parser would
  // wrongly resolve E1/F1 to it — the Atlas staging fixture shape.
  const ss = `<?xml version="1.0"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Alpha</t></si><si><t>Beta</t></si><si><t>Two</t></si></sst>`;
  const parsed = await parseXlsx(await xlsx(xml, ss));
  deepStrictEqual(parsed.sheet.rows, [["Alpha", "", "", "", "", ""]]);
  ok(
    parsed.notes.some((n) => n.includes("5 cells referenced a shared string that isn't in the file")),
    `shared-string note missing: ${JSON.stringify(parsed.notes)}`,
  );
});

// ── Already-fixed locks
await pin("Med3 lock: headerless comma numbers keep comma as the delimiter", () => {
  strictEqual(detectDelimiter("1,2\n3,4\n"), ",");
});
await pin("Low163 lock: <d/> shapes inside a pzfx comment do not count as values", () => {
  const text = readFileSync(new URL("../testdata/column.pzfx", import.meta.url), "utf8");
  const poisoned = text.replace("<GraphPadPrismFile", `<!-- ${"<d/>".repeat(2000001)} --><GraphPadPrismFile`);
  const imported = parsePzfx(poisoned);
  strictEqual(imported.tables.length, 1);
});
await pin("Low39 lock: file://server UNC authority survives .wsp read", () => {
  const xml = `<Workspace><SampleList><Sample><DataSet uri="file://server/share/sample.fcs"/><SampleNode name="S1"><Subpopulations/></SampleNode></Sample></SampleList></Workspace>`;
  const parsed = parseFlowWorkspace(xml);
  strictEqual(parsed.samples[0].sample.sourcePath, "//server/share/sample.fcs");
});

console.log(`# ${passed} passed`);
