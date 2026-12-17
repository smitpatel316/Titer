/// <reference types="node" />
// Sweep 136 Lane A pins (plane22/sweep136) on e5b6824b (2.7.1), re-fetched
// at lane start. Sweep 134 (#311-#315, merged) and sweep 135 (#320, open)
// diffs/file lists read first; open #316-#319/#321/#322 lists checked so
// nothing here duplicates an open lane (their files: security/mac-gate,
// signing docs, seq750 docs, plane21/c+d tests only, workflows/search).
// Areas hunted this lane: project-file read/write, pzfx/prism/csv/xlsx
// code paths, table grid ops, Rust MCP tools (skim), stats R-glue
// (webr.ts/r-queue skim), telemetry (skim), editor-adjacent exporters.
//
// FIXED here (§A FAIL on base e5b6824b, PASS on head):
//  A1 — .pzfx write dropped line breaks in titles with no word: the
//    reader (pzfx.ts cleanTitle) collapses each break in a table name,
//    column name, row title or info title to one space (break-only →
//    blank), and pzfxCellValue trims edge breaks in data cells
//    (break-only → blank) — all silently on a round-trip the writer
//    suite calls cell-identical. The .prism writer already warns
//    (fuzz/770); writePzfx now names both classes the same way.
//    Same family: a renamed row-title heading (columns[0] ≠ "Title")
//    was not written by either writer (the reader restores "Title")
//    and not named — the drop warning keyed only on the rowTitleHeader
//    sentinel. Both writers now name the effective heading.
//  A2 — table-data CSV/TXT/XLSX export rewrote a renamed title column's
//    numeric-looking titles under a comma decimal separator
//    ("1.234" → "1,234e0", "5." → "5,0"): the untouched-titles guard
//    keyed on the heading literally being "Title", but column 0 holds
//    titles whatever it is renamed to. Data cells still convert.
//  A3 — office-export / figure / drawing-object-export XML escapers
//    wrote C0 controls, U+FFFE/U+FFFF and lone surrogates raw into
//    OOXML/SVG, producing files no XML parser can open. They now strip
//    exactly what store/mcp-export.ts strips (keep in step).
//
// Clean controls (§B, pass on base and head by design): break-free
// .pzfx writes carry no break warning; a "Title"-named column exports
// comma-decimal the same as before; a tab in an Office title survives.
// Standalone: `node --import tsx tests/plane22/a.ts`.
import JSZip from "jszip";
import { writePzfx } from "../../src/lib/pzfx-write";
import { writePrism } from "../../src/lib/prism-write";
import { parsePzfx } from "../../src/lib/pzfx";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import { tableTextRows, tableToCsv } from "../../src/store/mcp-export";
import { buildOfficeDocument } from "../../src/lib/office-export";
import { composeFigureSvg, DEFAULT_LABEL_STYLE } from "../../src/lib/figure";
import { drawingObjectsSvg } from "../../src/lib/drawing-object-export";
import type { TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, detail = ""): void {
  if (cond) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
}

// ── A1: .pzfx line-break warnings ────────────────────────────────────
function pzfxIssues(name: string, data: TableData, extra: Record<string, unknown> = {}): string {
  const payload = {
    nodes: { t1: { id: "t1", type: "table", name, parentId: null, tableType: "column", data } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
    ...extra,
  } as unknown as ProjectFilePayload;
  return writePzfx(payload, "2.7.1").report.issues.map((i) => i.message).join("\n");
}

const baseData: TableData = { columns: ["Title", "A"], rows: [["r1", "1"]] };

check(
  "A1a row-title break warns (collapses to one space on read-back)",
  pzfxIssues("T", { columns: ["Title", "A"], rows: [["line\nbreak", "1"]] }).includes("1 title with a line break"),
);
check(
  "A1b column-name break warns",
  pzfxIssues("T", { columns: ["Title", "Col\nName"], rows: [["r1", "1"]] }).includes("1 title with a line break"),
);
check(
  "A1c table-name break warns",
  pzfxIssues("My\nTable", baseData).includes("1 title with a line break"),
);
check(
  "A1d break-only title reads back blank is named",
  pzfxIssues("T", { columns: ["Title", "A"], rows: [["\n\n", "1"]] }).includes("holding only line breaks reads back blank"),
);
check(
  "A1e data-cell interior break warns (kept inside, trimmed at edges)",
  pzfxIssues("T", { columns: ["Title", "A"], rows: [["r1", "a\nb"]] }).includes("1 data value with a line break"),
);
check(
  "A1f break-only data cell reads back blank is named",
  pzfxIssues("T", { columns: ["Title", "A"], rows: [["r1", "\n"]] }).includes("holding only line breaks reads back blank."),
);
check(
  "A1g info-title break warns",
  pzfxIssues("T", baseData, {
    nodes: {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: baseData },
      i1: { id: "i1", type: "info", name: "Info\nTitle", parentId: null, info: { constants: [], notes: "", linkedTableId: null } },
    },
    rootOrder: ["t1", "i1"],
    childOrder: { t1: [], i1: [] },
  }).includes("has a line break in its title"),
);
check(
  "A1h break-only info title names the fallback",
  pzfxIssues("T", baseData, {
    nodes: {
      t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: baseData },
      i1: { id: "i1", type: "info", name: "\n", parentId: null, info: { constants: [], notes: "", linkedTableId: null } },
    },
    rootOrder: ["t1", "i1"],
    childOrder: { t1: [], i1: [] },
  }).includes("fallback name"),
);
check("B1a break-free table carries no break warning", !pzfxIssues("T", baseData).includes("line break"));
{
  // The consequence the warning names, locked as a control (both sides):
  const payload = {
    nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["line\nbreak", "1"]] } } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  } as unknown as ProjectFilePayload;
  const back = parsePzfx(new TextDecoder().decode(writePzfx(payload, "2.7.1").bytes));
  const node = Object.values(back.project.nodes)[0];
  check("B1b read-back collapses the row-title break (why A1 warns)", node?.data?.rows[0]?.[0] === "line break", JSON.stringify(node?.data?.rows));
}
check(
  "A1i pzfx renamed row-title heading is named as not written",
  pzfxIssues("T", { columns: ["Subject", "A"], rows: [["r1", "1"]] }).includes("its row-title heading “Subject”"),
);
{
  const payload = {
    nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "column", data: { columns: ["Subject", "A"], rows: [["r1", "1"]] } } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  } as unknown as ProjectFilePayload;
  const prismText = (await writePrism(payload, "2.7.1")).report.issues.map((i) => i.message).join("\n");
  check("A1j prism renamed row-title heading is named as not written", prismText.includes("its row-title heading “Subject”"), prismText);
}
check(
  "B1c sentinel heading (Title + rowTitleHeader) still named, as before",
  pzfxIssues("T", { columns: ["Title", "A"], rows: [["r1", "1"]], rowTitleHeader: "Sample" }).includes("its row-title heading “Sample”"),
);
check(
  "B1d plain Title heading carries no heading bit",
  !pzfxIssues("T", baseData).includes("row-title heading"),
);

// ── A2: renamed title column under a comma decimal separator ─────────
const renamed: TableData = {
  columns: ["Subject", "A"],
  rows: [["1.234", "5.5"], ["5.", "2"], ["plain", "3"]],
};
check(
  "A2a renamed title column keeps its titles verbatim (comma export)",
  JSON.stringify(tableTextRows(renamed, ",")) === JSON.stringify([["1.234", "5,5"], ["5.", "2"], ["plain", "3"]]),
  JSON.stringify(tableTextRows(renamed, ",")),
);
check(
  "A2b renamed title column keeps its titles verbatim (xlsx rows)",
  JSON.stringify(tableTextRows(renamed, ",", "blank", { xlsx: true })) ===
    JSON.stringify([["1.234", "5,5"], ["5.", "2"], ["plain", "3"]]),
);
check(
  "A2c full CSV text carries the titles untouched, data converted",
  tableToCsv(renamed, ",") === "Subject,A\n1.234,\"5,5\"\n5.,2\nplain,3",
  JSON.stringify(tableToCsv(renamed, ",")),
);
check(
  "B2 Title-named control is unchanged",
  JSON.stringify(tableTextRows({ columns: ["Title", "A"], rows: [["1.234", "5.5"]] }, ",")) ===
    JSON.stringify([["1.234", "5,5"]]),
);

// ── A3: invalid-XML-char stripping in the OOXML/SVG escapers ─────────
const BAD = "\u0001\u000b\u0000\ufffe\ud800";
function testPng(width: number, height: number): Uint8Array {
  // Magic + IHDR only: the builder embeds the bytes verbatim and reads
  // the size from the OfficeImage fields + IHDR dims (pngSize).
  const bytes = new Uint8Array(8 + 4 + 4 + 13 + 4);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const dv = new DataView(bytes.buffer);
  dv.setUint32(8, 13);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  dv.setUint32(16, width);
  dv.setUint32(20, height);
  return bytes;
}
{
  const png = testPng(600, 300);
  const bytes = await buildOfficeDocument("word", { png, title: `Bad${BAD}Title`, widthPx: 600, heightPx: 300, dpi: 150 });
  const zip = await JSZip.loadAsync(bytes);
  const doc = await zip.file("word/document.xml")!.async("text");
  check("A3a Word title controls stripped, title kept", !doc.includes(BAD) && !doc.includes("\u0001") && doc.includes("BadTitle"), doc.slice(0, 400));
  const tabBytes = await buildOfficeDocument("word", { png, title: "A\tB", widthPx: 600, heightPx: 300, dpi: 150 });
  const tabDoc = await (await JSZip.loadAsync(tabBytes)).file("word/document.xml")!.async("text");
  check("B3a tab in an Office title survives (valid XML char)", tabDoc.includes("A\tB"));
}
{
  const { svg } = composeFigureSvg([], {
    panels: [],
    grid: { rows: 1, cols: 1 },
    figureSize: { widthIn: 7, heightIn: 5 },
    labelStyle: { ...DEFAULT_LABEL_STYLE },
    figureTitle: `Bad${BAD}Title`,
    sharedLegend: "none",
  });
  check("A3b figure title controls stripped, title kept", !svg.includes("\u0001") && svg.includes("BadTitle"));
}
{
  const svg = drawingObjectsSvg(
    [{ id: "d1", kind: "text", x: 0, y: 0, width: 200, height: 40, text: `Bad${BAD}text`, fontSize: 14 }],
    { scale: 1, offsetX: 0, offsetY: 0, fontFamily: "Arial" },
  );
  check("A3c drawing text controls stripped, text kept", !svg.includes("\u0001") && svg.includes("Badtext"), svg.slice(0, 400));
}

console.log(`\nplane22/a: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
