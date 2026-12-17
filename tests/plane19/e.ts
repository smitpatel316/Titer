/// <reference types="node" />
// Round 19 Lane E pins (flow/import/export) on origin/main 83f3fc1e (2.6.4).
// Standalone: node --import tsx tests/plane19/e.ts  (exit 1 on any failure)
//
// FIX pins FAIL on base 83f3fc1e and pass with this lane's fixes:
//  - XLSX duplicate <row r> silently merged into the earlier row and
//    duplicate <c r> silently overwrote, with no note (every other
//    anomaly in parseXlsx is noted). Values are unchanged; the merge /
//    overwrite is now named in the notes.
//  - fcsExportFileName passed control characters (NUL, tab, newline)
//    through into the suggested export file name.
// The Rust FCS duplicate-keyword sibling is pinned by the Rust unit
// test `duplicate_keywords_named_last_kept` in src-tauri/src/flow.rs.
// CONTROL pins pass on base and head: well-formed XLSX, the B-11 TSV
// and B-12 semicolon-CSV decimal-comma imports (verified fixed on
// 2.6.4), the shared-strings out-of-range note, ordinary FCS names.
//
// Cited, not duplicated (verified on 83f3fc1e this lane):
//  - BUG17-C1 (XLSX unterminated comment/CDATA/PI phantom rows) still
//    reproduces on 83f3fc1e and rides OPEN #281 — not re-fixed here.
//  - #289's Gating-ML unreferenced-definition warnings and .wsp
//    duplicate-Keyword warning are absent on 83f3fc1e; #289 is OPEN.
//  - #296 (sweep-133 flow) claims transforms/compensation/workspace/
//    wsp-reader; this lane touches none of those files.
import JSZip from "jszip";
import { parseXlsx, importTabularFile } from "../../src/lib/tabular-import";
import { fcsExportFileName } from "../../src/flow/fcs-export";

let passed = 0;
let failed = 0;
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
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
const row = (r: number, cells: string) => `<row r="${r}">${cells}</row>`;
const cell = (ref: string, v: string) => `<c r="${ref}"><v>${v}</v></c>`;

// ── FIX: duplicate XLSX rows merge by name, values unchanged ──
{
  const p = await parseXlsx(
    await xlsx(sheet(row(1, cell("A1", "1") + cell("B1", "2")) + row(1, cell("A1", "9")))),
  );
  check(
    "xlsx duplicate row: merged values kept, merge named",
    JSON.stringify(p.sheet.rows) === JSON.stringify([["9", "2"]]) &&
      p.notes.some((n) => /repeated a row number/.test(n)),
    JSON.stringify({ rows: p.sheet.rows, notes: p.notes }),
  );
}
// ── FIX: duplicate XLSX cell in one row overwrites by name ──
{
  const p = await parseXlsx(await xlsx(sheet(row(1, cell("A1", "1") + cell("A1", "9")))));
  check(
    "xlsx duplicate cell: last value kept, overwrite named",
    JSON.stringify(p.sheet.rows) === JSON.stringify([["9"]]) &&
      p.notes.some((n) => /repeated a cell reference/.test(n)),
    JSON.stringify({ rows: p.sheet.rows, notes: p.notes }),
  );
}
// ── FIX: FCS export names carry no control characters ──
check("fcsExportFileName drops NUL", fcsExportFileName("a\u0000b") === "ab.fcs", fcsExportFileName("a\u0000b"));
check(
  "fcsExportFileName drops tab/newline/DEL in both names",
  fcsExportFileName("a\tb", "c\nd\u007fe") === "ab - cde.fcs",
  fcsExportFileName("a\tb", "c\nd\u007fe"),
);
// ── CONTROL: ordinary FCS names unchanged ──
check("fcsExportFileName plain sample", fcsExportFileName("Fixture A") === "Fixture A.fcs");
check(
  "fcsExportFileName gated population",
  fcsExportFileName("Fixture A", "CD4 hi") === "Fixture A - CD4 hi.fcs",
);
check("fcsExportFileName slash is a dash", fcsExportFileName("A/B") === "A-B.fcs");
check("fcsExportFileName blank falls back", fcsExportFileName("  ") === "export.fcs");
// ── CONTROL: well-formed XLSX reads with no notes ──
{
  const p = await parseXlsx(await xlsx(sheet(row(1, cell("A1", "1") + cell("B1", "2")) + row(2, cell("A2", "3")))));
  check(
    "xlsx well-formed: rows read, no notes",
    JSON.stringify(p.sheet.rows) === JSON.stringify([["1", "2"], ["3"]]) && p.notes.length === 0,
    JSON.stringify({ rows: p.sheet.rows, notes: p.notes }),
  );
}
// ── CONTROL: shared-strings out-of-range blanked + noted (Low91 behaviour) ──
{
  const p = await parseXlsx(
    await xlsx(
      sheet(row(1, `<c r="A1" t="s"><v>9</v></c>`)),
      `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="1" uniqueCount="1"><si><t>Alpha</t></si></sst>`,
    ),
  );
  check(
    "xlsx shared-string miss blanked + noted",
    JSON.stringify(p.sheet.rows) === JSON.stringify([[""]]) &&
      p.notes.some((n) => /shared string that isn't in the file/.test(n)),
    JSON.stringify({ rows: p.sheet.rows, notes: p.notes }),
  );
}
// ── CONTROL: B-11 TSV decimal-comma values convert + note (fixed on 2.6.4) ──
{
  const t = await importTabularFile("x.tsv", "Value\n1,5\n2,75\n");
  const vals = t.data.rows.map((r) => r[1]);
  check(
    "B11 TSV decimal comma converts with note",
    JSON.stringify(vals) === JSON.stringify(["1.5", "2.75"]) &&
      t.notes.some((n) => /decimal comma/.test(n)),
    JSON.stringify({ vals, notes: t.notes }),
  );
}
// ── CONTROL: B-12 semicolon CSV keeps header, converts decimal comma ──
{
  const t = await importTabularFile("x.csv", "Group;Value\nA;1,5\nB;2,75\n");
  const vals = t.data.rows.map((r) => r[1]);
  check(
    "B12 semicolon decimal-comma CSV converts with note",
    JSON.stringify(vals) === JSON.stringify(["1.5", "2.75"]) &&
      t.notes.some((n) => /decimal comma/.test(n)) &&
      t.notes.some((n) => /column names/.test(n)),
    JSON.stringify({ vals, notes: t.notes }),
  );
}

console.log(`\nplane19/e: ${passed} passed / ${failed} failed`);
if (failed > 0) process.exit(1);
