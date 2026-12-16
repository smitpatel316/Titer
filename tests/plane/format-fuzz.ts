/// <reference types="node" />
// Lane C — format fuzz hardening pins (seq 765 clipboard, 766 .hlx,
// 767 .pzfx, 768 CSV, 769 XLSX, 770 .prism, 771 bubble export fidelity,
// 787 .pzf merge alignment). Standalone per-lane file (never checks.ts):
// run `node --import tsx tests/plane/format-fuzz.ts`.
// Each check pins the post-fix contract: malformed input errors loudly or
// is named in the report — never a silent merge, coercion, or drop — and
// valid-file round-trips stay deep-equal. Pins that PASS at base document
// already-hardened surfaces (769 XLSX caps, 767 C0 refusal).
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import { parseCsv } from "../../src/lib/prism-csv";
import { parseDelimited, detectDelimiter, parseXlsx } from "../../src/lib/tabular-import";
import { parseTSV, toTSV, pasteNames } from "../../src/views/tables/table-data";
import type { ClipboardOptions } from "../../src/lib/preferences";
import { parseProjectText, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { writePzfx } from "../../src/lib/pzfx-write";
import { parsePzfx } from "../../src/lib/pzfx";
import { parsePzf } from "../../src/lib/pzf";
import { writePrism } from "../../src/lib/prism-write";
import { convertPrism } from "../../src/lib/prism";
import { tableToCsv, tableToXlsx } from "../../src/store/mcp-export";
import { GRAPHS, newGraphOptions, plotColumns } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { readTable } from "../../src/lib/dataset";
import type { TableData } from "../../src/store/types";

let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => {
  return (async () => {
    try {
      await fn();
      passed++;
      console.log(`ok - ${name}`);
    } catch (err) {
      console.error(`not ok - ${name}: ${err instanceof Error ? err.message : String(err)}`);
      process.exitCode = 1;
    }
  })();
};

const mkProject = (data: TableData, name = "T"): ProjectFilePayload =>
  ({
    nodes: { t1: { id: "t1", type: "table", name, parentId: null, tableType: "column", data } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
  }) as unknown as ProjectFilePayload;

const edgeData: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r\\1", "1.5", "NaN"],
    ["r2", "-0", "Infinity"],
    ["uni\u{1F600}\u202Ertl", "1e300", ""],
    ["a<b>&\"c", "x\ny", "  pad  "],
  ],
};

// ── 768 CSV: junk after a closing quote is malformed, never appended ──
await check("768: parseCsv refuses junk after a closing quote", () => {
  throws(() => parseCsv('"a"b,c'), /characters after a closing quote/);
  throws(() => parseCsv('"a"x,"b"'), /characters after a closing quote/);
  // Padding spaces after the quote stay data (pre-existing tolerance).
  deepStrictEqual(parseCsv('"a" ,c'), [["a ", "c"]]);
  // A quote mid-field stays literal (pinned since B-60).
  deepStrictEqual(parseCsv('6",5'), [['6"', "5"]]);
});
await check("768: parseDelimited refuses junk after a closing quote (full parse)", () => {
  throws(() => parseDelimited('"a"b,c', ","), /characters after a closing quote/);
  // Junk after padding space stays forgiving (import-429 headings mode:
  // `"New York" 2.5` reads as one field under a tab delimiter).
  deepStrictEqual(parseDelimited('"New York" 2.5', "\t"), [["New York 2.5"]]);
  // Sampling for delimiter detection stays lenient (probes partial text).
  ok(typeof detectDelimiter('"a"b,c\nd,e\n') === "string");
  // Unterminated quote still refuses (B-60).
  throws(() => parseDelimited('A,B\n"1,2\n3,4\n', ","), /unterminated quoted field/);
  throws(() => parseCsv('A,B\n"1,2\n3,4'), /unterminated quoted field/);
});
await check("768: CSV export re-parses deep-equal (dot and comma decimals)", () => {
  const t: TableData = {
    columns: ["Title", "A,B", 'C"D'],
    rows: [
      ["r,1", "1.5", "NaN"],
      ["r2", "-0", "Infinity"],
      ["r3", "1e300", 'x"y'],
    ],
  };
  deepStrictEqual(parseCsv(tableToCsv(t, ".", {})), [
    ["Title", "A,B", 'C"D'],
    ["r,1", "1.5", "NaN"],
    ["r2", "-0", "Infinity"],
    ["r3", "1e300", 'x"y'],
  ]);
  // Comma-decimal export quotes the decimal comma, so the file still
  // re-parses as the same fields (values carry the comma text).
  deepStrictEqual(parseCsv(tableToCsv(t, ",", {}))[1], ["r,1", "1,5", "NaN"]);
});

// ── 765 clipboard: strict paste parse; forgiving default pinned in checks.ts ──
const noTitles = {
  includeColumnTitles: false,
  includeRowTitles: false,
  includeExcludedValues: false,
  includeBackgroundColors: false,
} as unknown as ClipboardOptions;
await check("765: strict parseTSV refuses unterminated quote and junk after quote", () => {
  throws(() => parseTSV('a\t"b\nc\td', true), /unterminated quoted cell/);
  throws(() => parseTSV('"abc\ndef\tghi', true), /unterminated quoted cell/);
  throws(() => parseTSV('"a"b\tc', true), /characters after a closing quote/);
  // Padding after a closing quote stays (trim rule for unquoted cells is
  // unchanged); quoted spaces survive.
  deepStrictEqual(parseTSV('" a "\tx', true), [[" a ", "x"]]);
});
await check("765: forgiving default parseTSV is unchanged (checks.ts FINDING pin)", () => {
  deepStrictEqual(parseTSV('"abc\ndef\tghi'), [["abc\ndef\tghi"]]);
  deepStrictEqual(parseTSV('"a"b\tc'), [["ab", "c"]]);
});
await check("765: toTSV -> strict parseTSV round-trips edge cells", () => {
  const t: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["r1", "1", "x\ty"],
      ["r2", "a\nb", 'q"z'],
      ["r3", "", " lead"],
      ["r4", "trail ", "a\rb"],
    ],
  };
  const text = toTSV(t, { r0: 0, c0: 1, r1: 3, c1: 2 }, ".", noTitles);
  deepStrictEqual(parseTSV(text, true), [
    ["1", "x\ty"],
    ["a\nb", 'q"z'],
    [null, " lead"],
    ["trail ", "a\rb"],
  ]);
});
await check("765: pasteNames reports a malformed paste as a problem, never partial names", () => {
  const t: TableData = { columns: ["Title", "A"], rows: [["r1", "1"]] };
  const pasted = pasteNames(t, "column", 1, '"A\nB');
  ok("problem" in pasted, JSON.stringify(pasted));
});

// ── 766 .hlx: round-trip deep-equal; bogus exclusion marks are named ──
await check("766: .hlx round-trip preserves edge cells and valid exclusions", () => {
  const data: TableData = { ...edgeData, excluded: ["1,2", "3,1"] };
  const parsed = parseProjectText(serializeProjectFile(mkProject(data)));
  ok(!("error" in parsed), JSON.stringify(parsed));
  if ("error" in parsed) return;
  const node = Object.values(parsed.project.nodes)[0] as { data: TableData };
  deepStrictEqual(node.data.rows, edgeData.rows);
  deepStrictEqual([...(node.data.excluded ?? [])].sort(), ["1,2", "3,1"]);
  deepStrictEqual(parsed.issues, []);
});
await check("766: hand-edited .hlx names excluded marks that name no cell", () => {
  const payload = JSON.parse(serializeProjectFile(mkProject({ ...edgeData, excluded: ["1,2"] }))) as {
    project: { nodes: Record<string, { data: { excluded?: string[] } }> };
  };
  const data = Object.values(payload.project.nodes)[0].data;
  data.excluded = ["1,2", "9,9", "bogus", "0,7"];
  const parsed = parseProjectText(JSON.stringify(payload));
  ok(!("error" in parsed), JSON.stringify(parsed));
  if ("error" in parsed) return;
  const node = Object.values(parsed.project.nodes)[0] as { data: TableData };
  deepStrictEqual(node.data.excluded, ["1,2"]);
  strictEqual(parsed.issues.length, 1);
  ok(/3 excluded-cell marks.*named no cell/.test(parsed.issues[0].message), parsed.issues[0].message);
});
await check("766: damaged .hlx errors loudly, never a partial project", () => {
  ok("error" in parseProjectText("not json {{{"));
  ok("error" in parseProjectText("{}"));
  const text = serializeProjectFile(mkProject(edgeData));
  ok("error" in parseProjectText(text.slice(0, Math.floor(text.length / 2))));
});

// ── 767 .pzfx: round-trip holds; unrepresentable characters refuse loudly ──
await check("767: .pzfx round-trip preserves XML chars, unicode, NaN/Inf/-0 text", () => {
  const res = writePzfx(mkProject({ ...edgeData, excluded: ["1,2"] }), "2.2.0");
  const parsed = parsePzfx(new TextDecoder().decode(res.bytes));
  const node = Object.values(parsed.project.nodes).find((n) => n.type === "table") as { data: TableData };
  // Seq 767 DECISION (plane2 lane G, supersedes this FINDING): an
  // empty-string cell still reads back null, but a text cell's edge
  // whitespace now SURVIVES (pzfxCellValue in pzfx.ts — real Prism files
  // write <d> values inline, so only line-break edge whitespace and
  // numeric-shaped padding trim). TITLES keep padding via the raw path
  // (BUG-4/BUG-7), as before. Numeric meaning is unaffected.
  deepStrictEqual(node.data.rows, [
    ["r\\1", "1.5", "NaN"],
    ["r2", "-0", "Infinity"],
    ["uni\u{1F600}\u202Ertl", "1e300", null],
    ["a<b>&\"c", "x\ny", "  pad  "],
  ]);
  deepStrictEqual(node.data.excluded, ["1,2"]);
});
await check("767: .pzfx write refuses a C0 control character by name", () => {
  throws(
    () => writePzfx(mkProject({ columns: ["Title", "A"], rows: [["a\u0001b", "1"]] }), "2.2.0"),
    /U\+0001.*XML cannot represent/,
  );
});
await check("767: malformed .pzfx XML reports an error issue, never throws mid-parse", () => {
  strictEqual(parsePzfx("<not xml").issues[0].severity, "error");
  strictEqual(parsePzfx("").issues[0].severity, "error");
  deepStrictEqual(parsePzfx("<not xml").tables, []);
});

// ── 769 XLSX: round-trip holds text non-finite spellings; limits refuse loudly ──
await check("769: .xlsx round-trip keeps Infinity/NaN/1e999 as text cells", async () => {
  const t: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [
      ["r1", "Infinity", "NaN", "1e999"],
      ["r2", "-Infinity", "-0", "1.5"],
    ],
  };
  const bytes = await tableToXlsx(t, "T", ".", {});
  const parsed = await parseXlsx(new Uint8Array(bytes));
  deepStrictEqual(parsed.sheet.rows, [
    ["Title", "A", "B", "C"],
    ["r1", "Infinity", "NaN", "1e999"],
    ["r2", "-Infinity", "-0", "1.5"],
  ]);
});
await check("769: corrupt .xlsx and over-limit tables refuse loudly", async () => {
  let threw = false;
  try {
    await parseXlsx(new Uint8Array([9, 9, 9]));
  } catch {
    threw = true;
  }
  ok(threw);
  threw = false;
  try {
    await tableToXlsx({ columns: ["Title", "A"], rows: [["r", "x".repeat(32768)]] }, "T", ".", {});
  } catch (err) {
    threw = /32,767/.test(err instanceof Error ? err.message : "");
  }
  ok(threw, "cell-char refusal");
  threw = false;
  try {
    await tableToXlsx({ columns: ["Title", "A"], rows: Array.from({ length: 1_048_576 }, () => [null, null]) }, "T", ".", {});
  } catch (err) {
    threw = /1,048,576/.test(err instanceof Error ? err.message : "");
  }
  ok(threw, "row-cap refusal");
});

// ── 770 .prism: break collapse is named at write; corrupt files throw ──
await check("770: .prism write names values whose line break collapses on read-back", async () => {
  const res = await writePrism(mkProject(edgeData), "2.2.0");
  const named = res.report.issues.filter((i) => /with a line break/.test(i.message));
  strictEqual(named.length, 1);
  ok(/becomes one space when the file is read back/.test(named[0].message), named[0].message);
  // Clean data writes without the warning (valid-file behavior unchanged).
  const clean = await writePrism(
    mkProject({ columns: ["Title", "A"], rows: [["r1", "1.5"]] }),
    "2.2.0",
  );
  strictEqual(clean.report.issues.filter((i) => /line break/.test(i.message)).length, 0);
});
await check("770: .prism round-trip preserves values; corrupt bytes throw loudly", async () => {
  const res = await writePrism(
    mkProject({
      columns: ["Title", "A", "B"],
      rows: [
        ["r1", "1.5", "NaN"],
        ["r2", "-0", "Infinity"],
      ],
      excluded: ["1,2"],
    }),
    "2.2.0",
  );
  const conv = await convertPrism(new Uint8Array(await res.bytes), "T");
  const node = Object.values(conv.project.nodes).find((n) => n.type === "table") as { data: TableData };
  deepStrictEqual(node.data.rows, [
    ["r1", "1.5", "NaN"],
    ["r2", "-0", "Infinity"],
  ]);
  deepStrictEqual(node.data.excluded, ["1,2"]);
  let threw = false;
  try {
    await convertPrism(new Uint8Array([1, 2, 3, 4]), "T");
  } catch {
    threw = true;
  }
  ok(threw);
});

// ── 771 bubble export fidelity: the cap is named in every rendering ──
await check("771: bubble plot over the point cap names the cap and both counts", () => {
  const rows = Array.from({ length: 6001 }, (_, i) => [`S${i}`, String(i), String(i % 97), "10"]);
  const table = readTable({ columns: ["Title", "H", "W", "N"], rows } as TableData);
  const options = { ...newGraphOptions("bubble-plot"), xVariable: "H", yVariable: "W", bubbleSizeVariable: "N" };
  const cols = plotColumns(table, "bubble-plot", options, "multiple");
  const fig = GRAPHS["bubble-plot"].build(cols, options, paintOf(options, 1), table.titles);
  const [trace] = fig.data as { x: number[] }[];
  ok(trace.x.length <= 5000 && trace.x.length > 0, `drawn=${trace.x.length}`);
  const annotations = (fig.layout.annotations ?? []) as { text?: string }[];
  // addNote renders the text with <br> line breaks in Plotly markup; the
  // cap name and counts ride along (exports keep "note" annotations).
  const noteText = annotations.map((a) => a.text ?? "").join("\n").replace(/<br\s*\/?>/gi, " ");
  ok(/Bubble plot point cap/.test(noteText), noteText.slice(0, 200));
  ok(/6001/.test(noteText), noteText.slice(0, 200));
});
await check("771: bubble plot under the cap has no cap note", () => {
  const table = readTable({
    columns: ["Title", "H", "W", "N"],
    rows: [
      ["S1", "170", "65", "10"],
      ["S2", "180", "80", "40"],
    ],
  } as TableData);
  const options = { ...newGraphOptions("bubble-plot"), xVariable: "H", yVariable: "W", bubbleSizeVariable: "N" };
  const cols = plotColumns(table, "bubble-plot", options, "multiple");
  const fig = GRAPHS["bubble-plot"].build(cols, options, paintOf(options, 1), table.titles);
  const annotations = (fig.layout.annotations ?? []) as { text?: string }[];
  ok(!annotations.some((a) => /point cap/.test(a.text ?? "")));
});

// ── 787 .pzf: positional misalignment is named; truncation errors ──
function taggedString(tag: number, s: string): Uint8Array {
  const body = new TextEncoder().encode(s);
  const out = new Uint8Array(6 + body.length + 1);
  const v = new DataView(out.buffer);
  v.setUint16(0, tag, true);
  v.setUint32(2, body.length + 1, true);
  out.set(body, 6);
  return out;
}
function columnBlock(title: string, values: (number | null)[], flags?: number[]): Uint8Array {
  const count = values.length;
  const rec = new Uint8Array(count * 12);
  const v = new DataView(rec.buffer);
  values.forEach((val, k) => {
    v.setUint32(k * 12, flags?.[k] ?? (val == null ? 0 : 1), true);
    v.setFloat32(k * 12 + 8, val ?? 0, true);
  });
  const head = new Uint8Array(12);
  const hv = new DataView(head.buffer);
  hv.setUint16(0, 0x0010, true);
  hv.setUint32(2, count * 12 + 6, true);
  hv.setUint32(8, count, true);
  const t = taggedString(0x0009, title);
  const out = new Uint8Array(t.length + head.length + rec.length);
  out.set(t, 0);
  out.set(head, t.length);
  out.set(rec, t.length + head.length);
  return out;
}
const concatBytes = (...arrs: Uint8Array[]) => {
  const o = new Uint8Array(arrs.reduce((a, x) => a + x.length, 0));
  let p = 0;
  for (const a of arrs) {
    o.set(a, p);
    p += a.length;
  }
  return o;
};
function pzfFile(blocks: { title: string; body: Uint8Array }[]): Uint8Array {
  const parts: Uint8Array[] = [new TextEncoder().encode("PCFFGRA4")];
  for (const b of blocks) {
    parts.push(taggedString(0x0009, b.title));
    const lh = new Uint8Array(6);
    const lv = new DataView(lh.buffer);
    lv.setUint16(0, 0x000a, true);
    lv.setUint32(2, b.body.length, true);
    parts.push(lh, b.body);
  }
  return concatBytes(...parts);
}
await check("787: .pzf columns of unequal length pad blanks AND name the short column", () => {
  const f = pzfFile([
    { title: "Data", body: concatBytes(columnBlock("Y1", [1.5, 2.5, null]), columnBlock("Y2", [9])) },
  ]);
  const r = parsePzf(f);
  const node = Object.values(r.project.nodes)[0] as { data: TableData };
  deepStrictEqual(node.data.rows, [
    [null, "1.5", "9"],
    [null, "2.5", null],
    [null, null, null],
  ]);
  const named = r.issues.filter((i) => /fewer values/.test(i.message));
  strictEqual(named.length, 1);
  ok(/“Y2”/.test(named[0].message), named[0].message);
});
await check("787: .pzf equal-length columns carry no misalignment note; truncation errors", () => {
  const f = pzfFile([
    { title: "Data", body: concatBytes(columnBlock("Y1", [1, 2]), columnBlock("Y2", [3, 4], [3, 1])) },
  ]);
  const r = parsePzf(f);
  strictEqual(r.issues.filter((i) => /fewer values/.test(i.message)).length, 0);
  const node = Object.values(r.project.nodes)[0] as { data: TableData };
  deepStrictEqual(node.data.excluded, ["0,2"]);
  const cut = pzfFile([{ title: "Data", body: columnBlock("Y1", [1, 2, 3, 4, 5]) }]);
  const bad = parsePzf(cut.slice(0, cut.length - 20));
  strictEqual(bad.issues[0].severity, "error");
  ok(/damaged/.test(bad.issues[0].message), bad.issues[0].message);
});

console.log(`format-fuzz: ${passed} checks passed${process.exitCode ? " (FAILURES above)" : ""}`);
if (process.exitCode) process.exit(1);
