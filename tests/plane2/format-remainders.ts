/// <reference types="node" />
// Lane G (plane2) — format remainders: 767 .pzfx text-cell whitespace
// decision, 769 XLSX CDATA literal handling, 787 merge .pzf (decision
// implemented), competing-risks engine core (Aalen–Johansen).
// Standalone per-lane file: `node --import tsx tests/plane2/format-remainders.ts`.
// Pins FAIL on base main and PASS on this lane's head.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { parsePzfx } from "../../src/lib/pzfx";
import { writePzfx } from "../../src/lib/pzfx-write";
import { parsePzf } from "../../src/lib/pzf";
import { parseXlsx } from "../../src/lib/tabular-import";
import { tableToXlsx } from "../../src/store/mcp-export";
import { executeMergeProject, type DocumentIo, type MergeDeps } from "../../src/store/mcp-document";
import { runAnalysis } from "../../src/stats/index";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import type { DocumentState } from "../../src/store/mcp-document";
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

const tableNode = (p: ProjectFilePayload) =>
  Object.values(p.nodes).find((n) => n.type === "table") as { data: TableData };

// ── 767 .pzfx: named cell-text behavior ──────────────────────────────────
// Decision (evidence: zero padded <d> values across tests/testdata/*.pzfx —
// real Prism files write values inline, `<d>1.</d>`, with newlines only
// BETWEEN elements): a <d> cell keeps its exact text, EXCEPT edge
// whitespace is trimmed when it carries a line break (pretty-printed
// files) or when the trimmed text is numeric-shaped (numbers carry no
// meaningful edge padding). An empty <d></d> reads as null; a spaces-only
// text cell is preserved. Titles already kept padding (BUG-4/BUG-7).
await check("767: .pzfx round-trip preserves text padding and spaces-only cells; empty reads null", () => {
  const data: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["r1", "  pad  "],
      ["r2", "   "],
      ["r3", ""],
      ["r4", "1.5"],
    ],
  };
  const res = writePzfx(mkProject(data), "2.2.0");
  const parsed = parsePzfx(new TextDecoder().decode(res.bytes));
  deepStrictEqual(tableNode(parsed.project).data.rows, [
    ["r1", "  pad  "],
    ["r2", "   "],
    ["r3", null],
    ["r4", "1.5"],
  ]);
});
await check("767: pretty-printed and padded-numeric <d> values trim; text padding kept", () => {
  const xml =
    `<GraphPadPrismFile><TableSequence></TableSequence><Table ID="T0" TableType="OneWay"><Title>T</Title>` +
    `<YColumn><Title>A</Title><Subcolumn>` +
    `<d>\n 1.5\n</d><d> 2.5 </d><d>  pad  </d><d></d><d>   </d><d>\n</d>` +
    `</Subcolumn></YColumn></Table></GraphPadPrismFile>`;
  const parsed = parsePzfx(xml);
  const rows = tableNode(parsed.project).data.rows.map((r) => r[1]);
  deepStrictEqual(rows, ["1.5", "2.5", "  pad  ", null, "   ", null]);
});

// ── 769 XLSX: CDATA is literal text, unwrapped to the Excel-visible value ─
async function craftedXlsx(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file(
    "xl/sharedStrings.xml",
    `<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">` +
      `<si><t><![CDATA[a &amp; <b>]]></t></si>` +
      `<si><t>a &amp; b</t></si>` +
      `<si><t>x<![CDATA[<y>]]>z</t></si>` +
      `</sst>`,
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>` +
      `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>` +
      `<c r="C1" t="inlineStr"><is><t><![CDATA[in &amp; out]]></t></is></c>` +
      `<c r="D1" t="s"><v>2</v></c></row>` +
      `</sheetData></worksheet>`,
  );
  return zip.generateAsync({ type: "uint8array" });
}
await check("769: XLSX reader unwraps CDATA literally (shared strings + inline), entities outside still decode", async () => {
  const parsed = await parseXlsx(await craftedXlsx());
  deepStrictEqual(parsed.sheet.rows[0], ["a &amp; <b>", "a & b", "in &amp; out", "x<y>z"]);
});
await check("769: XLSX round-trip still keeps Infinity/NaN text cells (R1 proven, kept)", async () => {
  const t: TableData = {
    columns: ["Title", "A", "B"],
    rows: [["r1", "Infinity", "NaN"]],
  };
  const parsed = await parseXlsx(new Uint8Array(await tableToXlsx(t, "T", ".", {})));
  deepStrictEqual(parsed.sheet.rows, [
    ["Title", "A", "B"],
    ["r1", "Infinity", "NaN"],
  ]);
});

// ── 787 .pzf merge: decision implemented ─────────────────────────────────
// (.pzf columns align positionally with null row titles, so the loud
// mismatch report is the short-column naming in the .pzf read itself.)
function taggedString(tag: number, s: string): Uint8Array {
  const body = new TextEncoder().encode(s);
  const out = new Uint8Array(6 + body.length + 1);
  const v = new DataView(out.buffer);
  v.setUint16(0, tag, true);
  v.setUint32(2, body.length + 1, true);
  out.set(body, 6);
  return out;
}
function columnBlock(title: string, values: (number | null)[]): Uint8Array {
  const rec = new Uint8Array(values.length * 12);
  const v = new DataView(rec.buffer);
  values.forEach((val, k) => {
    v.setUint32(k * 12, val == null ? 0 : 1, true);
    v.setFloat32(k * 12 + 8, val ?? 0, true);
  });
  const head = new Uint8Array(12);
  const hv = new DataView(head.buffer);
  hv.setUint16(0, 0x0010, true);
  hv.setUint32(2, values.length * 12 + 6, true);
  hv.setUint32(8, values.length, true);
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
const pzfBytes = () => {
  const body = concatBytes(columnBlock("Y1", [1.5, 2.5, null]), columnBlock("Y2", [9]));
  const lh = new Uint8Array(6);
  new DataView(lh.buffer).setUint16(0, 0x000a, true);
  new DataView(lh.buffer).setUint32(2, body.length, true);
  return concatBytes(new TextEncoder().encode("PCFFGRA4"), taggedString(0x0009, "Data"), lh, body);
};
await check("787: .pzf short columns are named in the read issues (loud mismatch)", () => {
  const r = parsePzf(pzfBytes());
  const named = r.issues.filter((i) => /fewer values/.test(i.message));
  strictEqual(named.length, 1);
  ok(/“Y2”/.test(named[0].message), named[0].message);
});
await check("787: MCP merge executor merges a .pzf file, warnings ride along", async () => {
  const state = {
    nodes: { t1: { id: "t1", type: "table", name: "Mine", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r", "1"]] } } },
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    activeNodeId: "t1",
    filePath: null,
    isDirty: false,
    revision: 0,
  } as unknown as DocumentState;
  let applied: unknown = null;
  const deps: MergeDeps = {
    getState: () => state,
    mergeProject: (doc) => {
      applied = doc;
    },
    io: { readPrismBytes: async () => pzfBytes() } as unknown as DocumentIo,
  };
  const out = (await executeMergeProject(deps, { path: "/tmp/incoming.pzf" }, "project-1")).result as {
    merged_tables: number;
    merged: string[];
    warnings: string[];
  };
  strictEqual(out.merged_tables, 1);
  ok(out.merged.some((m) => m.includes("Data")), JSON.stringify(out.merged));
  ok(out.warnings.some((w) => /fewer values/.test(w)), JSON.stringify(out.warnings));
  ok(applied !== null, "merge applied as one store step");
});
await check("787: merge sources accept .pzf (GUI executor, chooser, MCP + prompt copy)", () => {
  const gui = readFileSync("src/store/document-import.ts", "utf8");
  // Scoped to mergeProjectFile (Low #277): the file's import branch
  // also matches '.endsWith(".pzf")', so a whole-file search would
  // still pass if the merge implementation lost its .pzf handling.
  const mergeStart = gui.indexOf("const mergeProjectFile");
  ok(mergeStart !== -1, "mergeProjectFile present");
  const mergeRegion = gui.slice(mergeStart, gui.indexOf('undefined, "pzf")', mergeStart));
  ok(mergeRegion.includes('.endsWith(".pzf")'), "GUI merge reads .pzf bytes");
  const rust = readFileSync("src-tauri/src/main.rs", "utf8");
  // Scoped to choose_merge_file for the same reason (Low #277): the
  // import chooser carries the same filter string elsewhere in the
  // file, so only the region inside the merge filter proves it.
  const chooserStart = rust.indexOf("fn choose_merge_file");
  ok(chooserStart !== -1, "choose_merge_file present");
  const chooserRegion = rust.slice(chooserStart, rust.indexOf("fn cancel_quit", chooserStart));
  ok(/add_filter\("GraphPad Prism File", &\["pzfx", "prism", "pzf"\]\)/.test(chooserRegion), "native merge chooser offers .pzf");
  const mcp = readFileSync("src-tauri/src/mcp/tools_read.rs", "utf8");
  ok(mcp.includes(".hlx / .pzt appends"), "merge description present");
  ok(/Merge another project file[\s\S]{0,400}\.prism \/ \.pzfx \/ \.pzf/.test(mcp), "merge description names .pzf as converted-then-merged");
  const prompt = readFileSync("src/lib/ai-prompt.ts", "utf8");
  ok(prompt.includes("`.hlx`, `.pzt`, `.prism`, `.pzfx` or `.pzf`"), "AI prompt merge list includes .pzf");
});

// ── Competing risks: Aalen–Johansen core ──────────────────────────────────
// Oracle: hand-computed and independently reproduced in Python (see PR).
// Subjects (time,status) status 0=censored, 1/2=causes:
// (1,1)(2,2)(3,1)(4,0)(5,2)(6,1)(7,0)(8,0) -> CIF1=0.40625, CIF2=0.28125.
const crStat = (outcome: { stats?: { label: string; value: number | null }[] }, label: string) =>
  outcome.stats?.find((s) => s.label === label)?.value ?? null;
await check("CR: Aalen-Johansen CIFs match hand-oracle values", async () => {
  const data: TableData = {
    columns: ["Title", "Time", "Status"],
    rows: [
      ["s1", "1", "1"], ["s2", "2", "2"], ["s3", "3", "1"], ["s4", "4", "0"],
      ["s5", "5", "2"], ["s6", "6", "1"], ["s7", "7", "0"], ["s8", "8", "0"],
    ],
  } as TableData;
  const out = await runAnalysis("competing-risks" as never, data, { time: "Time", status: "Status" } as never);
  ok(!("error" in out), JSON.stringify(out));
  if ("error" in out) return;
  strictEqual(crStat(out, "Cumulative incidence, cause 1"), 0.40625);
  strictEqual(crStat(out, "Cumulative incidence, cause 2"), 0.28125);
});
await check("CR: all-censored errors loudly; single-cause computes with a loud note", async () => {
  const censored: TableData = {
    columns: ["Title", "Time", "Status"],
    rows: [["s1", "1", "0"], ["s2", "2", "0"]],
  } as TableData;
  const bad = await runAnalysis("competing-risks" as never, censored, { time: "Time", status: "Status" } as never);
  ok("error" in bad && /censored/.test(bad.error ?? ""), JSON.stringify(bad));
  const single: TableData = {
    columns: ["Title", "Time", "Status"],
    rows: [["s1", "1", "1"], ["s2", "2", "0"], ["s3", "3", "1"]],
  } as TableData;
  const out = await runAnalysis("competing-risks" as never, single, { time: "Time", status: "Status" } as never);
  ok(!("error" in out), JSON.stringify(out));
  if ("error" in out) return;
  strictEqual(crStat(out, "Cumulative incidence, cause 1"), 1);
  ok(/only one cause/i.test(out.notes ?? ""), out.notes ?? "");
});
await check("CR: bad codes, non-positive times, and missing picks refuse by name", async () => {
  const mk = (rows: string[][]): TableData => ({ columns: ["Title", "Time", "Status"], rows }) as TableData;
  const code = await runAnalysis("competing-risks" as never, mk([["s1", "1", "1.5"]]), { time: "Time", status: "Status" } as never);
  ok("error" in code && /cause code/.test(code.error ?? ""), JSON.stringify(code));
  const time = await runAnalysis("competing-risks" as never, mk([["s1", "0", "1"]]), { time: "Time", status: "Status" } as never);
  ok("error" in time && /positive/.test(time.error ?? ""), JSON.stringify(time));
  const nopick = await runAnalysis("competing-risks" as never, mk([["s1", "1", "1"]]), {} as never);
  ok("error" in nopick && /time variable/.test(nopick.error ?? ""), JSON.stringify(nopick));
});

await check("CR: grouped run names an all-censored group; .hlx round-trip keeps the params", async () => {
  const grouped: TableData = {
    columns: ["Title", "Time", "Status", "Group"],
    rows: [
      ["s1", "1", "1", "A"], ["s2", "2", "2", "A"], ["s3", "3", "0", "A"],
      ["s4", "1", "0", "B"], ["s5", "2", "0", "B"],
    ],
  } as TableData;
  const out = await runAnalysis("competing-risks" as never, grouped, { time: "Time", status: "Status", groupBy: "Group" } as never);
  ok(!("error" in out), JSON.stringify(out));
  if ("error" in out) return;
  // A: CIF1 = 1/3, CIF2 = (2/3)(1/2) = 1/3. B: all censored -> 0s + note.
  ok(Math.abs(crStat(out, "Cumulative incidence, cause 1 (A)")! - 1 / 3) < 1e-12, "CIF1 A");
  ok(Math.abs(crStat(out, "Cumulative incidence, cause 2 (A)")! - 1 / 3) < 1e-12, "CIF2 A");
  strictEqual(crStat(out, "Cumulative incidence, cause 1 (B)"), 0);
  ok(/“B” holds no events/.test(out.notes ?? ""), out.notes ?? "");
  const payload = mkProject(grouped);
  (payload.nodes as Record<string, unknown>)["a1"] = {
    id: "a1", type: "analysis", name: "Competing risks", parentId: "t1",
    analysisType: "competing-risks", analysisParams: { time: "Time", status: "Status", groupBy: "Group" },
  };
  (payload.childOrder as Record<string, string[]>)["t1"] = ["a1"];
  const parsed = parseProjectText(serializeProjectFile(payload));
  ok(!("error" in parsed), JSON.stringify(parsed));
  if ("error" in parsed) return;
  const node = Object.values(parsed.project.nodes).find((n) => n.type === "analysis") as { analysisParams?: unknown };
  deepStrictEqual(node.analysisParams, { time: "Time", status: "Status", groupBy: "Group" });
});

await check("CR sweep129: case-variant group spellings pool into the first-seen level", async () => {
  // Control (1,1)(2,2) + control (3,0) is the grouped fixture's A cell
  // (CIF1 = CIF2 = 1/3, 3 subjects) under two spellings; a raw-text
  // compare dropped the lowercase subject from every group.
  const data: TableData = {
    columns: ["Title", "Time", "Status", "Group"],
    rows: [
      ["s1", "1", "1", "Control"], ["s2", "2", "2", "Control"], ["s3", "3", "0", "control"],
      ["s4", "1", "0", "Other"], ["s5", "2", "0", "Other"],
    ],
  } as TableData;
  const out = await runAnalysis("competing-risks" as never, data, {
    time: "Time",
    status: "Status",
    groupBy: "Group",
  } as never);
  ok(!("error" in out), JSON.stringify(out));
  if ("error" in out) return;
  const control = out.survivalGroups?.find((g) => g.group === "Control");
  strictEqual(control?.subjects, 3, JSON.stringify(out.survivalGroups));
  strictEqual(control?.events, 2, JSON.stringify(out.survivalGroups));
  ok(Math.abs(crStat(out, "Cumulative incidence, cause 1 (Control)")! - 1 / 3) < 1e-12, "CIF1 Control pooled");
  ok(Math.abs(crStat(out, "Cumulative incidence, cause 2 (Control)")! - 1 / 3) < 1e-12, "CIF2 Control pooled");
  // A bad cause code on a variant-spelling row is validated, not dropped.
  const bad: TableData = {
    columns: ["Title", "Time", "Status", "Group"],
    rows: [["s1", "1", "1", "Control"], ["s2", "2", "1.5", "control"]],
  } as TableData;
  const badOut = await runAnalysis("competing-risks" as never, bad, {
    time: "Time",
    status: "Status",
    groupBy: "Group",
  } as never);
  ok("error" in badOut && /cause code/.test(badOut.error ?? ""), JSON.stringify(badOut));
});

console.log(`format-remainders: ${passed} checks passed${process.exitCode ? " (FAILURES above)" : ""}`);
if (process.exitCode) process.exit(1);
