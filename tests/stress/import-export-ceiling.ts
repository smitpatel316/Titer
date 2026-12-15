// L5 — Import/export at the 500k-row ceiling: behaviour pins (standalone,
// run via `node --import tsx tests/stress/import-export-ceiling.ts`).
//
// Pins BEHAVIOUR only (loud refusal / exact round-trip), never timing.
// At base (before the L5 fixes) the refusal pins FAIL: a truncated XLSX
// sheet imported its matched prefix silently, tableToXlsx wrote
// valid-looking workbooks past Excel's row/column/cell limits, and
// parsePzfx attempted any file however large. The round-trip guards
// pass at base and head alike — they exist so the fixes can't quietly
// break valid files. Sizes are the smallest that reproduce each
// behaviour deterministically (the Excel row boundary needs a real
// 1,048,576-row sheet; everything else is small).
import assert from "node:assert/strict";
import JSZip from "jszip";
import { importTabularFile, parseDelimited, parseXlsx } from "../../src/lib/tabular-import";
import * as pzfxNs from "../../src/lib/pzfx";
const { parsePzfx } = pzfxNs;
import { writePzfx } from "../../src/lib/pzfx-write";
import { tableToCsv, tableToXlsx } from "../../src/store/mcp-export";
import type { TableData } from "../../src/store/types";

// Fallbacks so the pin still runs (and fails on behaviour, not imports)
// against a base tree that predates the exported cap constants. Read
// off the namespace: a named import of a not-yet-existing export fails
// at link time on base before any assertion can run.
const PZFX_CHARS_CAP = pzfxNs.MAX_PZFX_CHARS ?? 32 * 1024 * 1024;
const PZFX_VALUES_CAP = pzfxNs.MAX_PZFX_VALUES ?? 2_000_000;

let passed = 0;
const ok = (name: string) => {
  passed++;
  console.log(`ok ${passed} - ${name}`);
};

function hashRows(rows: (string | null)[][]): string {
  let h = 0x811c9dc5;
  for (const r of rows)
    for (const c of r) {
      const t = c ?? "";
      for (let i = 0; i < t.length; i++) {
        h ^= t.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      h ^= 0xff;
      h = Math.imul(h, 0x01000193);
    }
  return (h >>> 0).toString(16);
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function genData(n: number): TableData {
  const next = rng(99);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < n; i++)
    rows.push([null, String(i), (next() * 1e6).toPrecision(17), (next() * 100).toPrecision(17)]);
  return { columns: ["Title", "X", "Y1", "Y2"], rows };
}

const smallData: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    [null, "1", "2"],
    [null, "3", "4"],
    [null, "5", "6"],
  ],
};

/** Rebuild `bytes` with the sheet part replaced — a valid zip whose
 *  sheet XML is truncated/corrupt, the malformed-huge-input shape. */
async function xlsxWithSheetXml(bytes: Uint8Array, sheetXml: string): Promise<Uint8Array> {
  const zip = await JSZip.loadAsync(bytes);
  const out = new JSZip();
  for (const name of Object.keys(zip.files)) {
    if (name.endsWith("/")) continue;
    out.file(name, name === "xl/worksheets/sheet1.xml" ? sheetXml : await zip.files[name].async("uint8array"));
  }
  return out.generateAsync({ type: "uint8array" });
}

// ── Silent truncation: XLSX ──────────────────────────────────────────────
{
  const good = await tableToXlsx(smallData, "S");
  const zip = await JSZip.loadAsync(good);
  const sheetXml: string = await zip.files["xl/worksheets/sheet1.xml"].async("string");
  // Valid zip, sheet XML cut mid-row: at base this imported the matched
  // prefix with no error and no note.
  const cut = sheetXml.slice(0, Math.floor(sheetXml.length * 0.6));
  await assert.rejects(parseXlsx(await xlsxWithSheetXml(good, cut)), /truncated or corrupt/);
  ok("xlsx sheet cut mid-row refuses loudly instead of importing a prefix");
  // Last row never closes (</sheetData> present): at base the row vanished.
  const unclosed = sheetXml.replace(/<\/row>\s*<\/sheetData>/, "</sheetData>");
  assert.notEqual(unclosed, sheetXml);
  await assert.rejects(parseXlsx(await xlsxWithSheetXml(good, unclosed)), /truncated or corrupt/);
  ok("xlsx row that never closes refuses loudly instead of dropping the row");
  // Guard: a well-formed sheet still imports in full.
  const parsed = await parseXlsx(good);
  assert.equal(parsed.sheet.rows.length, 4);
  ok("valid xlsx still imports every row");
}

// ── Silent invalid output: XLSX writer past Excel's limits ─────────────
{
  const sharedRow: (string | null)[] = [null, "1"];
  const tooManyRows: TableData = {
    columns: ["Title", "A"],
    rows: Array.from({ length: 1_048_577 }, () => sharedRow),
  };
  await assert.rejects(
    tableToXlsx(tooManyRows, "Lim", ".", { includeColumnTitles: false }),
    /1,048,576/,
  );
  ok("xlsx export refuses 1,048,577 sheet rows (Excel limit) instead of writing an invalid workbook");
  const atLimit: TableData = {
    columns: ["Title", "A"],
    rows: Array.from({ length: 1_048_575 }, () => sharedRow),
  };
  const bytes = await tableToXlsx(atLimit, "Lim");
  assert.ok(bytes.length > 0);
  ok("xlsx export accepts exactly 1,048,576 sheet rows (titles row included)");
  await assert.rejects(
    tableToXlsx({ columns: ["Title", "A"], rows: [[null, "x".repeat(32_768)]] }, "Lim"),
    /32,767/,
  );
  ok("xlsx export refuses a 32,768-character cell");
  const cellOk = await tableToXlsx({ columns: ["Title", "A"], rows: [[null, "x".repeat(32_767)]] }, "Lim");
  assert.ok(cellOk.length > 0);
  ok("xlsx export accepts a 32,767-character cell");
  const wide: TableData = {
    columns: ["Title", ...Array.from({ length: 16_385 }, (_, i) => `C${i}`)],
    rows: [Array.from({ length: 16_386 }, () => "1")],
  };
  await assert.rejects(tableToXlsx(wide, "Lim"), /16,384/);
  ok("xlsx export refuses 16,385 data columns (Excel limit)");
}

// ── Unbounded parse: PZFX import caps ───────────────────────────────────
{
  const project = {
    nodes: {
      t1: { id: "t1", type: "table" as const, name: "S", parentId: null, tableType: "column" as const, data: smallData },
    },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  };
  const valid = new TextDecoder().decode(writePzfx(project as any, "test").bytes);
  const padded = valid + " ".repeat(PZFX_CHARS_CAP);
  const refused = parsePzfx(padded);
  assert.equal(refused.tables.length, 0);
  assert.ok(refused.issues.some((i) => i.severity === "error" && /too large to import/.test(i.message)));
  ok("pzfx over the character cap refuses with an error instead of importing");
  const manyValues =
    `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">` +
    `<Table ID="Table0" TableType="OneWay"><Title>T</Title>` +
    `<YColumn><Title>Y</Title><Subcolumn>${"<d>1</d>".repeat(PZFX_VALUES_CAP + 1)}</Subcolumn></YColumn></Table>` +
    `</GraphPadPrismFile>`;
  const refusedValues = parsePzfx(manyValues);
  assert.equal(refusedValues.tables.length, 0);
  assert.ok(refusedValues.issues.some((i) => i.severity === "error" && /too large to import/.test(i.message)));
  ok("pzfx over the value cap refuses with an error instead of building millions of nodes");
  // Guard: a truncated pzfx was already a loud error at base.
  const truncated = parsePzfx(valid.slice(0, Math.floor(valid.length * 0.6)));
  assert.equal(truncated.tables.length, 0);
  assert.ok(truncated.issues.some((i) => i.severity === "error"));
  ok("truncated pzfx stays a loud error");
}

// ── Guards: valid-file round-trips stay exact (17 significant digits) ───
{
  const data = genData(5000);
  const project = {
    nodes: {
      t1: { id: "t1", type: "table" as const, name: "RT", parentId: null, tableType: "xy" as const, data },
    },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  };
  const back = parsePzfx(new TextDecoder().decode(writePzfx(project as any, "test").bytes));
  const node = Object.values(back.project.nodes).find((n) => n.type === "table") as any;
  assert.equal(hashRows(node.data.rows), hashRows(data.rows));
  ok("pzfx write -> parse round-trip is cell-exact");
}
{
  const data = genData(5000);
  const csv = tableToCsv(data, ".");
  const back = await importTabularFile("rt.csv", csv, undefined, false);
  assert.equal(hashRows(back.data.rows), hashRows(data.rows));
  ok("csv export -> import round-trip is cell-exact");
}
{
  // Decimal-comma semicolon file: detection must behave identically at
  // scale — every converted cell named, values cell-exact after a
  // comma-separator export round-trip.
  const next = rng(5);
  const lines = ["X;Y1;Y2"];
  for (let i = 0; i < 5000; i++)
    lines.push(
      `${i};${(next() * 1e6).toPrecision(17).replace(".", ",")};${(next() * 100).toPrecision(17).replace(".", ",")}`,
    );
  const imported = await importTabularFile("comma.csv", lines.join("\n") + "\n", undefined, false);
  assert.ok(imported.notes.some((n) => /10000 cells used a decimal comma/.test(n)));
  const back = await importTabularFile("comma2.csv", tableToCsv(imported.data, ","), undefined, false);
  assert.equal(hashRows(back.data.rows), hashRows(imported.data.rows));
  ok("decimal-comma csv round-trip is cell-exact with the conversion named");
}
{
  // Guard: an unterminated quoted field was already refused at base.
  assert.throws(() => parseDelimited('A,B\n"1,2\n3,4\n', ","), /unterminated quoted field/);
  ok("csv with an unterminated quoted field stays a loud error");
}

console.log(`\nimport-export-ceiling: ${passed} pins passed`);
