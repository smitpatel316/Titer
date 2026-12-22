// Sweep 128 lane LIB/PRISM/DATA-OPS pins (wired into `npm test` and
// the scoped-gate `sweep-128-lib-import` leg; also runnable standalone:
// `node --import tsx tests/sweep-128-lib-import.ts`).
//
// NEW behaviour (FAIL on base f9a5c271, PASS on head):
//  1. xlsx parts are sanitized once (comments stripped, CDATA
//     entity-escaped) before matched+declared scans, so tag-shaped
//     text in CDATA/comments imports as the literal instead of
//     hard-refusing as "truncated or corrupt" (or importing a
//     comment's <row> as a phantom row).
//  2. pzfx import refuses an element flood past MAX_PZFX_ELEMENTS
//     with the same too-large error shape, before parseXml builds a
//     node per element — the value cap alone let ~10M <a/> through.
//  3. Prism/pzfx export reports name each dropped graph/layout/
//     saved-layout exactly once across issue messages (report fields
//     unchanged); flow-sample/script warnings are kept.
//
// REGRESSION pins (PASS on base and head, labelled): genuinely
// truncated xlsx sheet/shared-strings still refuse; a valid pzfx
// still imports; the element cap leaves headroom over the value cap
// for table structure. The 500k-row x 3-col pzfx import (~1.51M
// elements, ~1.2 GB peak) is deliberately not pinned here — the cap
// arithmetic below is the guard, without the memory cost in a gate.

import assert from "node:assert/strict";
import JSZip from "jszip";
import { parseXlsx } from "../src/lib/tabular-import";
import * as pzfxNs from "../src/lib/pzfx";
import { writePrism } from "../src/lib/prism-write";
import { writePzfx } from "../src/lib/pzfx-write";
import type { PrismWriteReport } from "../src/lib/prism-write-report";

const { parsePzfx } = pzfxNs;
// Namespace read with fallback so the pin fails on behaviour, not at
// link time, against a base tree without the exported cap.
const MAX_PZFX_ELEMENTS = pzfxNs.MAX_PZFX_ELEMENTS ?? 2_500_000;

let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

// ── 1. xlsx CDATA / comment literals ─────────────────────────────────

async function book(sheetXml: string, sharedStrings?: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="t" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file("xl/worksheets/sheet1.xml", sheetXml);
  if (sharedStrings !== undefined) zip.file("xl/sharedStrings.xml", sharedStrings);
  return zip.generateAsync({ type: "uint8array" });
}

{
  // (a) Shared-string CDATA holding <si> (and an & that must survive
  // the escape/decode round-trip), plus a comment holding a whole
  // phantom <si> in the same part.
  const parsed = await parseXlsx(
    await book(
      `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row></sheetData></worksheet>`,
      `<?xml version="1.0"?><sst><!-- <si><t>phantom</t></si> --><si><t><![CDATA[<si> & <c>]]></t></si><si><t>Beta</t></si></sst>`,
    ),
  );
  assert.deepEqual(parsed.sheet.rows, [["<si> & <c>", "Beta"]]);
  ok("xlsx shared-string CDATA <si> imports as the literal, comment <si> is not a string");
}
{
  // (b) Inline-string CDATA holding <c> and <row>.
  const parsed = await parseXlsx(
    await book(
      `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t><![CDATA[<c> <row>]]></t></is></c><c r="B1"><v>2</v></c></row></sheetData></worksheet>`,
    ),
  );
  assert.deepEqual(parsed.sheet.rows, [["<c> <row>", "2"]]);
  ok("xlsx inlineStr CDATA <c>/<row> imports as the literal");
}
{
  // (c) A comment in sheetData holding a whole <row>…</row>: neither
  // a declared-count mismatch nor a phantom imported row.
  const parsed = await parseXlsx(
    await book(
      `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row><!-- <row r="2"><c r="A2"><v>99</v></c></row> --><row r="2"><c r="A2"><v>2</v></c></row></sheetData></worksheet>`,
    ),
  );
  assert.deepEqual(parsed.sheet.rows, [["1"], ["2"]]);
  ok("xlsx comment <row> in sheetData is neither refused nor imported");
}
{
  // REGRESSION: genuinely truncated parts still refuse — a cell that
  // opens and never closes (declared > matched), and a shared string
  // that never closes.
  await assert.rejects(
    parseXlsx(
      await book(
        `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1"><v>1</v></row></sheetData></worksheet>`,
      ),
    ),
    /truncated or corrupt/,
  );
  await assert.rejects(
    parseXlsx(
      await book(
        `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c></row></sheetData></worksheet>`,
        `<?xml version="1.0"?><sst><si><t>Alpha</t></si><si><t>Beta</t></sst>`,
      ),
    ),
    /truncated or corrupt/,
  );
  ok("REGRESSION truncated xlsx sheet/shared-strings still refuse");
}

// ── 2. pzfx element budget ───────────────────────────────────────────

{
  // Zero <d> values, under the char cap, past the element cap: the
  // refusal is the usual too-large error issue, no parse, no tables.
  const flood = `<GraphPadPrismFile>${"<a/>".repeat(MAX_PZFX_ELEMENTS + 1)}</GraphPadPrismFile>`;
  assert.ok(flood.length < pzfxNs.MAX_PZFX_CHARS);
  const refused = parsePzfx(flood);
  assert.equal(refused.tables.length, 0);
  assert.ok(
    refused.issues.some((i) => i.severity === "error" && /too large to import/.test(i.message)),
    JSON.stringify(refused.issues),
  );
  ok("pzfx element flood past the cap refuses with the too-large error");
  // REGRESSION guard: the element budget leaves structure headroom
  // over the value cap (a max-size table's <d> elements plus its
  // columns/titles), so legit large tables are not newly refused.
  assert.ok(MAX_PZFX_ELEMENTS > pzfxNs.MAX_PZFX_VALUES);
  ok("REGRESSION pzfx element cap exceeds the value cap (structure headroom)");
}

// ── 3. Export report naming dedupe ───────────────────────────────────

const project = {
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Data 1",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "A", "B"],
        rows: [
          [null, "1", "2"],
          [null, "3", "4"],
        ],
      },
    },
    g1: { id: "g1", type: "graph", name: "Scatter plot", parentId: "t1", graphType: "xy-scatter", graphOptions: {} },
    f1: { id: "f1", type: "figure", name: "Main figure", parentId: null, panels: [] },
    s1: { id: "s1", type: "sample", name: "SampleNode", parentId: null },
  },
  rootOrder: ["t1", "f1", "s1"],
  childOrder: { t1: ["g1"] },
  activeNodeId: "t1",
  savedLayouts: [{ id: "l1", name: "Journal", style: {} }],
  scripts: [{ id: "sc1", name: "MyScript", text: "// hi", runOnOpen: false, runOnClose: false }],
};

const occurrences = (report: PrismWriteReport, name: string): number =>
  report.issues.reduce((n, i) => n + i.message.split(name).length - 1, 0);

{
  const prism = await writePrism(project as never, "test");
  const pzfx = writePzfx(project as never, "test");
  for (const [format, report] of [
    ["prism", prism.report],
    ["pzfx", pzfx.report],
  ] as const) {
    // Fields unchanged.
    assert.deepEqual(report.graphsNotWritten, ["Scatter plot"], format);
    assert.deepEqual(report.layoutsNotWritten, ["Main figure"], format);
    assert.deepEqual(report.savedLayoutsNotWritten, ["Journal"], format);
    // Each dropped item named exactly once across issue messages.
    // Sweep 159: saved-layout presets are named via the
    // savedLayoutsNotWritten field only — the writer issue that
    // restated them is dropped, so "Journal" occurs 0x in issues
    // and exactly once in the field asserted above.
    for (const name of ["Scatter plot", "Main figure"]) {
      assert.equal(occurrences(report, name), 1, `${format}: ${name} named ${occurrences(report, name)}x`);
    }
    assert.equal(occurrences(report, "Journal"), 0, `${format}: Journal named ${occurrences(report, "Journal")}x in issues`);
  }
  ok("prism+pzfx reports name each dropped graph/layout/saved-layout once, fields unchanged");
  // Kept: the warnings the graphs detail does not cover.
  const prismMsgs = prism.report.issues.map((i) => i.message).join("\n");
  assert.ok(prismMsgs.includes("Flow samples not written (1): SampleNode"), prismMsgs);
  assert.ok(prismMsgs.includes("Project scripts not written (1): MyScript"), prismMsgs);
  ok("prism flow-sample and script warnings are kept");
  // REGRESSION: the written pzfx still imports.
  const back = parsePzfx(new TextDecoder().decode(pzfx.bytes));
  assert.equal(back.tables.length, 1);
  ok("REGRESSION written pzfx still imports");
}

console.log(`\nsweep-128-lib-import: ${passed} pins passed`);
