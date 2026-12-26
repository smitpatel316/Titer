/// <reference types="node" />
// Sweep 136 pins, graphs-stats lane (base 80a16779). Standalone:
//   node --import tsx tests/sweep136/graphs-stats.ts
// Exit 1 while any check fails (fix pins FAIL on base, PASS on head;
// controls pass on both by design).
//
//  1 High — .prism `replicatesCount` was unvalidated: a grouped table
//    fabricated that many subcolumns per group (hang/OOM), and a
//    negative/fractional count shifted the CSV cursor so following
//    datasets read the wrong columns. Now sanitized once (whole number
//    0..50,000, else warned + ignored/unknown), and grouped padding
//    past the declared width / ceiling pads only to the widest dataset.
//  2 Med — .prism known-layout refusal treated an absent declaration
//    (CSV width) as a declaration, dropping importable tables whose
//    trailing subcolumns are empty. Now refused only against a real
//    declaration or past the import ceiling; messages name what
//    actually bounds the layout.
//  3 Med — XLSX export wrote numeric-looking row titles (and header
//    titles) as number cells, losing their exact text ("1.230" → 1.23).
//    Column 0 and the header row are labels, never numbers.
//  5 Low — add-drawing-object accepted a malformed crop (silently
//    normalized to a crop never asked for) and a crop on a non-picture.
//    The patch path's shaped check + only-a-picture rule now apply.
//  6 Low — figure font-family and office embedded-extension attribute
//    interpolations were unescaped: a quote/C0 control broke the XML.
//  7 Low — office finite guards: fittedInches, the Keynote script
//    builders, and keynoteSizePoints overflow still emitted
//    Infinity/NaN/0 sizes.
//  8 Low — .pzfx line-break warning counted every data column (grouped
//    subcolumns double-counted, subcolumn-label breaks counted though
//    never written), misstated break-only table/dataset titles as
//    reading back blank (the reader substitutes a fallback), and fired
//    for tables left out. Now counts written titles, after the
//    left-out checks. (Bug 4, variable-types, is another lane's.)
import JSZip from "jszip";
import { convertPrism, replicateCount } from "../../src/lib/prism";
import { tableToXlsx } from "../../src/store/mcp-export";
import {
  executeAddDrawingObject,
  executeUpdateDrawingObject,
  type GraphJobDeps,
  type GraphJobState,
} from "../../src/store/mcp-graphs";
import type { McpJob } from "../../src/native";
import { composeFigureSvg, DEFAULT_LABEL_STYLE } from "../../src/lib/figure";
import {
  buildKeynoteScript,
  buildKeynoteScriptMulti,
  buildOfficeDocument,
  keynoteSizePoints,
} from "../../src/lib/office-export";
import { writePzfx } from "../../src/lib/pzfx-write";
import type { ProjectFilePayload } from "../../src/lib/project-file";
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
const j = (v: unknown): string => JSON.stringify(v);
function throwsWith(fn: () => unknown, needle: string): boolean {
  try {
    fn();
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}
async function throwsWithAsync(fn: () => Promise<unknown>, needle: string): Promise<boolean> {
  try {
    await fn();
  } catch (err) {
    return err instanceof Error && err.message.includes(needle);
  }
  return false;
}

// ── 1+2: .prism replicatesCount + known-layout refusal ────────────────
interface PrismSetSpec {
  title: string;
  range?: string;
  replicates?: number;
  missing?: boolean;
}
interface PrismTableSpec {
  name: string;
  format?: string;
  dataFormat?: string;
  replicatesCount?: number;
  declaredCols?: number;
  csv: string;
  sets: PrismSetSpec[];
}
async function buildPrism(tables: PrismTableSpec[]): Promise<Uint8Array> {
  const z = new JSZip();
  let n = 0;
  const uid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
  const sheetUids: string[] = [];
  const attrs: Record<string, { title: string }> = {};
  for (const t of tables) {
    const sheetUid = uid();
    const tableUid = uid();
    sheetUids.push(sheetUid);
    attrs[sheetUid] = { title: t.name };
    const setUids = t.sets.map(() => uid());
    z.file(
      `data/sheets/${sheetUid}/sheet.json`,
      JSON.stringify({
        "@class": "DataSheet",
        title: t.name,
        table: {
          uid: tableUid,
          format: t.format ?? "column",
          dataFormat: t.dataFormat ?? "y_replicates",
          ...(t.replicatesCount === undefined ? {} : { replicatesCount: t.replicatesCount }),
          dataSets: setUids,
        },
      }),
    );
    z.file(
      `data/tables/${tableUid}/content.json`,
      JSON.stringify({
        ...(t.declaredCols === undefined ? {} : { numberOfColumns: t.declaredCols }),
        numberOfRows: 2,
        version: 1,
      }),
    );
    z.file(`data/tables/${tableUid}/data.csv`, t.csv);
    t.sets.forEach((set, i) => {
      if (set.missing) return;
      z.file(
        `data/sets/${setUids[i]}.json`,
        JSON.stringify({
          "@class": "DataSet",
          uid: setUids[i],
          format: t.dataFormat ?? "y_replicates",
          title: set.title,
          attributes: ["DS_ATTR_Y"],
          ...(set.range === undefined ? {} : { "replicate ranges": [{ range: set.range }] }),
          ...(set.replicates === undefined
            ? {}
            : { replicates: Array.from({ length: set.replicates }, () => ({})) }),
        }),
      );
    });
  }
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { graphs: [], layouts: [], analyses: [], info: [], data: sheetUids },
      sheetAttributesMap: attrs,
    }),
  );
  return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
}
function tableNamed(
  project: Awaited<ReturnType<typeof convertPrism>>["project"],
  name: string,
): TableData | undefined {
  return project.rootOrder
    .map((id) => project.nodes[id])
    .find((node) => node?.type === "table" && node.name === name)?.data;
}
const goodTable: PrismTableSpec = {
  name: "Good",
  declaredCols: 2,
  csv: "1,2\n3,4\n",
  sets: [{ title: "G", range: "0~1" }],
};

// 1a: the pure fallback itself never returns an unusable count.
check(
  "1a replicateCount fallback sanitizes huge/negative/fractional, keeps valid",
  replicateCount({} as never, { replicatesCount: 200000 } as never) === 0 &&
    replicateCount({} as never, { replicatesCount: -5 } as never) === 0 &&
    replicateCount({} as never, { replicatesCount: 1.5 } as never) === 0 &&
    replicateCount({} as never, { replicatesCount: 3 } as never) === 3,
);

// 1b: grouped replicatesCount past the ceiling fabricates nothing.
{
  const { project, report, prismIndex } = await convertPrism(
    await buildPrism([
      {
        name: "Grouped",
        format: "grouped",
        replicatesCount: 200000,
        declaredCols: 4,
        csv: "10,11,12,13\n20,21,22,23\n",
        sets: [
          { title: "A", range: "0~1" },
          { title: "B", range: "0~1" },
        ],
      },
    ]),
    "sweep136-grouped-huge.prism",
  );
  const data = tableNamed(project, "Grouped");
  check(
    "1b grouped replicatesCount 200000 imports the 4 real columns, no fabricated padding",
    j(data?.columns) === j(["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"]) &&
      j(data?.rows) === j([
        [null, "10", "11", "12", "13"],
        [null, "20", "21", "22", "23"],
      ]) &&
      data?.groups === 2 &&
      data?.replicates === 2,
    `cols=${(data?.columns ?? []).length} replicates=${data?.replicates}`,
  );
  check(
    "1c unusable replicatesCount is named and kept out of the prism index",
    report.issues.some((i) => i.message.includes("replicatesCount is 200000")) &&
      prismIndex?.tables[0]?.replicatesCount === undefined,
    report.issues.map((i) => i.message).join(" | ").slice(0, 300),
  );
}

// 1d: a valid replicatesCount that contradicts the declared width pads
// only to the widest dataset instead of fabricating empty subcolumns.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      {
        name: "Grouped",
        format: "grouped",
        replicatesCount: 20000,
        declaredCols: 4,
        csv: "10,11,12,13\n20,21,22,23\n",
        sets: [
          { title: "A", range: "0~1" },
          { title: "B", range: "0~1" },
        ],
      },
    ]),
    "sweep136-grouped-contradiction.prism",
  );
  const data = tableNamed(project, "Grouped");
  check(
    "1d grouped replicatesCount 20000 vs 4 declared columns pads only to the widest dataset",
    j(data?.columns) === j(["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"]) && data?.replicates === 2,
    `cols=${(data?.columns ?? []).length} replicates=${data?.replicates}`,
  );
  check(
    "1e the padding clamp is named",
    report.issues.some((i) => i.message.includes("replicatesCount (20000)") && i.message.includes("widest dataset")),
    report.issues.map((i) => i.message).join(" | ").slice(0, 300),
  );
}

// 1f: control — a consistent replicatesCount still pads a ragged group.
{
  const { project, prismIndex } = await convertPrism(
    await buildPrism([
      {
        name: "Grouped",
        format: "grouped",
        replicatesCount: 3,
        declaredCols: 5,
        csv: "10,11,12,13,14\n20,21,22,23,24\n",
        sets: [
          { title: "A", range: "0~1" },
          { title: "B", range: "0~2" },
        ],
      },
    ]),
    "sweep136-grouped-ok.prism",
  );
  const data = tableNamed(project, "Grouped");
  check(
    "1f consistent replicatesCount still pads the ragged group (control)",
    j(data?.columns) === j(["Title", "A:Y1", "A:Y2", "A:Y3", "B:Y1", "B:Y2", "B:Y3"]) &&
      j(data?.rows) ===
        j([
          [null, "10", "11", null, "12", "13", "14"],
          [null, "20", "21", null, "22", "23", "24"],
        ]) &&
      data?.replicates === 3 &&
      prismIndex?.tables[0]?.replicatesCount === 3,
    j(data?.columns),
  );
}

// 1f2: grouped final width past the ceiling refuses even when
// replicates == widestGroup (CodeRabbit #359 major): 100 groups with
// widths [30000, 1, ...] have a known sum of 30,099 but padding every
// group to 30,000 would emit 3,000,000 columns.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "Grouped",
        format: "grouped",
        csv: "1\n2\n",
        sets: [
          { title: "Wide", range: "0~29999" },
          ...Array.from({ length: 99 }, (_, i) => ({ title: `G${i}`, range: "0~0" })),
        ],
      },
    ]),
    "sweep136-grouped-final-ceiling.prism",
  );
  check(
    "1f2 grouped final span past ceiling refuses the table, fabricates nothing",
    tableNamed(project, "Grouped") === undefined &&
      report.issues.some((i) => i.message.includes("import ceiling") && i.message.includes("left out")),
    report.issues.map((i) => i.message).join(" | ").slice(0, 300),
  );
}

// 1f3: an inferred unknown width past the ceiling refuses too
// (CodeRabbit #359): no declaration, one bare dataset, a 50,001-field
// CSV row as the width on offer.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "T",
        replicatesCount: -5,
        csv: `${Array.from({ length: 50001 }, () => "1").join(",")}\n`,
        sets: [{ title: "A" }],
      },
    ]),
    "sweep136-inferred-ceiling.prism",
  );
  check(
    "1f3 inferred width past ceiling refuses the table",
    tableNamed(project, "T") === undefined &&
      report.issues.some((i) => i.message.includes("import ceiling")),
    report.issues.map((i) => i.message).join(" | ").slice(0, 300),
  );
}

// 1g: a missing dataset with a negative/fractional replicatesCount is
// unknown (inferred from the declared width), never a cursor shift.
for (const bad of [-1, 1.5]) {
  const { project, report } = await convertPrism(
    await buildPrism([
      {
        name: "T",
        replicatesCount: bad,
        declaredCols: 3,
        csv: "99,10,11\n98,20,21\n",
        sets: [{ title: "Gone", missing: true }, { title: "B", range: "0~1" }],
      },
    ]),
    "sweep136-missing-bad-count.prism",
  );
  const data = tableNamed(project, "T");
  check(
    `1g missing dataset replicatesCount ${bad} infers the skip, next dataset unshifted`,
    j(data?.columns) === j(["Title", "B_1", "B_2"]) &&
      j(data?.rows) ===
        j([
          [null, "10", "11"],
          [null, "20", "21"],
        ]),
    j(data),
  );
  check(
    `1h missing dataset replicatesCount ${bad} is named`,
    report.issues.some((i) => i.message.includes(`replicatesCount is ${bad}`)),
    report.issues.map((i) => i.message).join(" | ").slice(0, 300),
  );
}

// 1i: a present dataset with no replicates/ranges and an unusable
// replicatesCount is unknown (inferred), not a negative-width dataset.
{
  const { project } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "T",
        replicatesCount: -5,
        declaredCols: 3,
        csv: "99,10,11\n98,20,21\n",
        sets: [{ title: "A" }, { title: "B", range: "0~1" }],
      },
    ]),
    "sweep136-bare-bad-count.prism",
  );
  const data = tableNamed(project, "T");
  check(
    "1i bare dataset replicatesCount -5 infers its width, next dataset unshifted",
    j(data?.columns) === j(["Title", "A", "B_1", "B_2"]) &&
      j(data?.rows) ===
        j([
          [null, "99", "10", "11"],
          [null, "98", "20", "21"],
        ]),
    j(data),
  );
}

// 2a: no declaration + known layout wider than the CSV (trailing empty
// subcolumn omitted from every row) imports null-padded.
{
  const { project, report } = await convertPrism(
    await buildPrism([{ name: "T", csv: "10\n20\n", sets: [{ title: "A", range: "0~1" }] }]),
    "sweep136-absent-declaration.prism",
  );
  const data = tableNamed(project, "T");
  check(
    "2a absent declaration: known layout wider than CSV imports null-padded",
    j(data?.columns) === j(["Title", "A_1", "A_2"]) &&
      j(data?.rows) ===
        j([
          [null, "10", null],
          [null, "20", null],
        ]),
    j(data),
  );
  check(
    "2b absent declaration: no refusal claiming a declaration",
    !report.issues.some((i) => i.message.includes("declares only")),
    report.issues.map((i) => i.message).join(" | "),
  );
}

// 2c: control — an explicit declaration still refuses an over-wide layout.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      { name: "Over", declaredCols: 1, csv: "10,11\n20,21\n", sets: [{ title: "A", range: "0~1" }] },
    ]),
    "sweep136-explicit-over.prism",
  );
  check(
    "2c explicit declaredCols=1 still refuses the over-wide layout (control)",
    tableNamed(project, "Over") === undefined &&
      tableNamed(project, "Good") !== undefined &&
      report.issues.some((i) => i.message.includes("already span 2 columns but the file declares only 1")),
    report.issues.map((i) => i.message).join(" | "),
  );
}

// 2d: absent declaration + one unknown count that can't be inferred
// refuses, naming the CSV width — not a declaration that wasn't made.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "Unknown",
        csv: "10\n20\n",
        sets: [{ title: "A", range: "0~1" }, { title: "Gone", missing: true }],
      },
    ]),
    "sweep136-absent-unknown.prism",
  );
  const refusal = report.issues.find((i) => i.message.includes("already span 2 columns"));
  check(
    "2d absent declaration + unknown count refuses naming the CSV width, not a declaration",
    tableNamed(project, "Unknown") === undefined &&
      refusal !== undefined &&
      refusal.message.includes("CSV") &&
      !refusal.message.includes("declares only"),
    report.issues.map((i) => i.message).join(" | "),
  );
}

// 2e: absent declaration + known layout past the import ceiling refuses
// on the ceiling, not on the CSV width.
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "Huge",
        csv: "10,11\n20,21\n",
        sets: [
          { title: "A", range: "0~29999" },
          { title: "B", range: "0~29999" },
        ],
      },
    ]),
    "sweep136-absent-huge.prism",
  );
  const refusal = report.issues.find((i) => i.message.includes("already span 60000 columns"));
  check(
    "2e absent declaration past the ceiling refuses on the ceiling",
    tableNamed(project, "Huge") === undefined &&
      refusal !== undefined &&
      refusal.message.includes("import ceiling") &&
      !refusal.message.includes("declares only"),
    report.issues.map((i) => i.message).join(" | ").slice(0, 400),
  );
}

// 2f: a declaration over the ceiling is clamped — the refusal names the
// real declaration and the ceiling, not "declares only 50,000".
{
  const { project, report } = await convertPrism(
    await buildPrism([
      goodTable,
      {
        name: "Clamped",
        declaredCols: 50001,
        csv: "10,11\n20,21\n",
        sets: [
          { title: "A", range: "0~29999" },
          { title: "B", range: "0~20000" },
        ],
      },
    ]),
    "sweep136-clamped.prism",
  );
  const refusal = report.issues.find((i) => i.message.includes("already span 50001 columns"));
  check(
    "2f clamped declaration refusal names the declaration and the ceiling",
    tableNamed(project, "Clamped") === undefined &&
      refusal !== undefined &&
      refusal.message.includes("declares 50001") &&
      refusal.message.includes("import ceiling") &&
      !refusal.message.includes("declares only 50000"),
    report.issues.map((i) => i.message).join(" | ").slice(0, 400),
  );
}

// ── 3: XLSX numeric-looking titles stay text ──────────────────────────
async function sheetXml(bytes: Uint8Array): Promise<string> {
  const zip = await JSZip.loadAsync(bytes);
  return zip.file("xl/worksheets/sheet1.xml")!.async("text");
}
{
  const data: TableData = {
    columns: ["Subject", "2024"],
    rows: [
      ["1.230", "5.5"],
      ["5.", "2"],
    ],
  };
  const xml = await sheetXml(await tableToXlsx(data, "T", ","));
  check(
    "3a XLSX comma separator: row titles 1.230/5. and header 2024 stay text, data stays numeric",
    xml.includes('<c r="A2" t="inlineStr"><is><t xml:space="preserve">1.230</t></is></c>') &&
      xml.includes('<c r="A3" t="inlineStr"><is><t xml:space="preserve">5.</t></is></c>') &&
      xml.includes('<c r="B1" t="inlineStr"><is><t xml:space="preserve">2024</t></is></c>') &&
      xml.includes('<c r="B2"><v>5.5</v></c>') &&
      xml.includes('<c r="B3"><v>2</v></c>') &&
      !xml.includes("<v>1.23</v>"),
    xml.slice(0, 600),
  );
  const xmlDot = await sheetXml(await tableToXlsx(data, "T", "."));
  check(
    "3b XLSX point separator: row titles stay text too, data stays numeric",
    xmlDot.includes('<c r="A2" t="inlineStr"><is><t xml:space="preserve">1.230</t></is></c>') &&
      xmlDot.includes('<c r="B2"><v>5.5</v></c>'),
    xmlDot.slice(0, 600),
  );
  const xmlNoHeader = await sheetXml(
    await tableToXlsx(data, "T", ",", { includeColumnTitles: false }),
  );
  check(
    "3c XLSX without header row: first data row's title stays text, its data stays numeric",
    xmlNoHeader.includes('<c r="A1" t="inlineStr"><is><t xml:space="preserve">1.230</t></is></c>') &&
      xmlNoHeader.includes('<c r="B1"><v>5.5</v></c>'),
    xmlNoHeader.slice(0, 600),
  );
}

// ── 5: add-drawing-object crop ────────────────────────────────────────
{
  const job = (action: string, args: unknown): McpJob =>
    ({ job_id: "job-x", project_id: "p1", action, args, status: "queued" }) as never;
  const state: GraphJobState = {
    nodes: {
      g1: {
        id: "g1",
        type: "graph",
        name: "G",
        parentId: null,
        graphType: "xy-scatter",
        drawingObjects: [
          { id: "o1", kind: "rect", x: 0, y: 0, width: 40, height: 40 },
          {
            id: "pic",
            kind: "picture",
            x: 0,
            y: 0,
            width: 40,
            height: 40,
            src: "data:image/png;base64,AAAA",
            crop: { left: 0.1, top: 0.1, width: 0.5, height: 0.5 },
          },
        ],
      },
    },
    rootOrder: ["g1"],
    childOrder: { g1: [] },
    activeNodeId: "g1",
  } as never;
  const rig = () => {
    const added: Record<string, unknown>[] = [];
    const calls: unknown[][] = [];
    const deps: GraphJobDeps = {
      getState: () => state,
      addDrawingObject: (_nodeId, object) => void added.push(object as never),
      updateDrawingObject: (nodeId, id, patch) => void calls.push(["update", nodeId, id, patch]),
    };
    return { added, calls, deps };
  };
  const add = (object: unknown) => {
    const { added, deps } = rig();
    let threw = "";
    try {
      executeAddDrawingObject(job("add", { node_id: "g1", object }), deps);
    } catch (err) {
      threw = err instanceof Error ? err.message : String(err);
    }
    return { added, threw };
  };
  {
    const r = add({
      kind: "rect",
      x: 0,
      y: 0,
      width: 40,
      height: 40,
      crop: { left: 0.2, top: 0, width: 0.4, height: 1 },
    });
    check(
      "5a add rect with a well-formed crop refuses as only-a-picture, dispatches nothing",
      /only a picture/.test(r.threw) && r.added.length === 0,
      j(r),
    );
  }
  {
    const r = add({
      kind: "picture",
      x: 0,
      y: 0,
      width: 40,
      height: 40,
      src: "data:image/png;base64,AAAA",
      crop: { left: 0.5, top: 0, width: "x", height: 1 },
    });
    check(
      "5b add picture with a malformed crop refuses, dispatches nothing",
      /object\.crop/.test(r.threw) && r.added.length === 0,
      j(r),
    );
  }
  {
    const r = add({
      kind: "picture",
      x: 0,
      y: 0,
      width: 40,
      height: 40,
      src: "data:image/png;base64,AAAA",
      crop: { left: 0.2, top: 0, width: 0.4, height: 1 },
    });
    check(
      "5c add picture with a valid crop stores it unchanged (control)",
      r.threw === "" && j(r.added[0]?.crop) === j({ left: 0.2, top: 0, width: 0.4, height: 1 }),
      j(r),
    );
  }
  // Patch controls: the probe refactor must keep E9-E13 behaviour.
  const upd = (objectId: string, patch: unknown) => {
    const { calls, deps } = rig();
    let threw = "";
    try {
      executeUpdateDrawingObject(job("update", { node_id: "g1", object_id: objectId, patch }), deps);
    } catch (err) {
      threw = err instanceof Error ? err.message : String(err);
    }
    return { calls, threw };
  };
  {
    const r = upd("pic", { crop: { x: 0, y: 0, width: 10, height: 10 } });
    check(
      "5d patch malformed crop still refuses as patch.crop (control)",
      /patch\.crop/.test(r.threw) && r.calls.length === 0,
      j(r),
    );
  }
  {
    const r = upd("o1", { crop: { left: 0, top: 0, width: 1, height: 1 } });
    check(
      "5e patch full-frame crop on a rect still refuses as only-a-picture (control)",
      /only a picture object can be cropped/.test(r.threw) && r.calls.length === 0,
      j(r),
    );
  }
  {
    const r = upd("pic", { crop: { left: 0.2, top: 0, width: 0.4, height: 1 } });
    check(
      "5f patch valid crop on a picture still dispatches the normalized crop (control)",
      r.threw === "" &&
        j(r.calls) === j([["update", "g1", "pic", { crop: { left: 0.2, top: 0, width: 0.4, height: 1 } }]]),
      j(r),
    );
  }
}

// ── 6: XML escaping of font-family / embedded Extension ───────────────
{
  const { svg } = composeFigureSvg(
    [],
    {
      panels: [
        {
          graphId: "g1",
          label: "A",
          title: "Panel",
          titleStyle: { fontFamily: 'Pan"el\u0003' },
          row: 0,
          col: 0,
          rowSpan: 1,
          colSpan: 1,
        },
      ],
      grid: { rows: 1, cols: 1 },
      figureSize: { widthIn: 7, heightIn: 5 },
      labelStyle: { ...DEFAULT_LABEL_STYLE, fontFamily: 'Lab"el\u0001' },
      figureTitle: "Figure",
      figureTitleStyle: { fontFamily: 'Tit"le\u0002' },
      sharedLegend: "shared",
    },
    [{ name: "S", color: "#000000" }],
  );
  check(
    "6a figure font-family values are escaped and stripped of controls",
    svg.includes('font-family="Lab&quot;el"') &&
      svg.includes('font-family="Tit&quot;le"') &&
      svg.includes('font-family="Pan&quot;el"') &&
      !/[\u0001\u0002\u0003]/.test(svg),
    svg.slice(0, 800),
  );
}
function testPng(width: number, height: number): Uint8Array {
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
  for (const target of ["word", "powerpoint"] as const) {
    // Sweep 175 D4: a non-bare embedded filename (quote/control char,
    // traversal) is refused outright instead of escaped into the package.
    let refused = false;
    try {
      await buildOfficeDocument(target, {
        png,
        title: "T",
        widthPx: 600,
        heightPx: 300,
        dpi: 150,
        insert: "embed",
        embeddedData: [{ name: 'data.csv"\u0001', bytes: new Uint8Array([1, 2, 3]) }],
      });
    } catch (e) {
      refused = /bare filename/.test(String(e));
    }
    check(`6b ${target} non-bare embedded filename is refused (sweep 175 D4)`, refused);
  }
}

// ── 7: office finite guards ───────────────────────────────────────────
{
  const png = testPng(600, 300);
  const base = { png, title: "T", widthPx: 600, heightPx: 300, dpi: 150 };
  check(
    "7a fittedInches: infinite width throws instead of cx=NaN",
    await throwsWithAsync(() => buildOfficeDocument("word", { ...base, widthPx: Infinity }), "positive image size"),
  );
  check(
    "7b fittedInches: infinite DPI throws instead of a 0-size image",
    await throwsWithAsync(() => buildOfficeDocument("word", { ...base, dpi: Infinity }), "positive DPI"),
  );
  check(
    "7c fittedInches: finite inputs overflowing the division throw",
    await throwsWithAsync(
      () => buildOfficeDocument("powerpoint", { ...base, widthPx: 1e308, dpi: 1e-308 }),
      "positive image size",
    ),
  );
  check(
    "7d buildKeynoteScript: infinite widthPt throws instead of a literal Infinity",
    throwsWith(
      () =>
        buildKeynoteScript({
          pngPath: "/tmp/a.png",
          outPath: "/tmp/a.key",
          title: "T",
          widthPt: Infinity,
          heightPt: 100,
        }),
      "positive image size",
    ),
  );
  check(
    "7e buildKeynoteScriptMulti: infinite heightPt throws",
    throwsWith(
      () =>
        buildKeynoteScriptMulti(
          [{ pngPath: "/tmp/a.png", title: "T", widthPt: 100, heightPt: Infinity }],
          "/tmp/a.key",
        ),
      "positive image size",
    ),
  );
  check(
    "7f keynoteSizePoints: finite inputs overflowing to Infinity throw",
    throwsWith(() => keynoteSizePoints(1e308, 100, 1e-308), "positive image size"),
  );
  check(
    "7g keynoteSizePoints ordinary size unchanged (control)",
    j(keynoteSizePoints(600, 300, 150)) === j({ widthPt: 288, heightPt: 144 }),
  );
  const script = buildKeynoteScript({
    pngPath: "/tmp/a.png",
    outPath: "/tmp/a.key",
    title: "T",
    widthPt: 288,
    heightPt: 144,
  });
  check(
    "7h buildKeynoteScript ordinary size unchanged (control)",
    script.includes("set imgW to 288") && script.includes("set imgH to 144"),
  );
}

// ── 8: .pzfx line-break warning ───────────────────────────────────────
function pzfxIssues(tables: { name: string; tableType: string; data: TableData }[]): string {
  const nodes: Record<string, unknown> = {};
  const rootOrder: string[] = [];
  const childOrder: Record<string, string[]> = {};
  tables.forEach((t, i) => {
    const id = `t${i + 1}`;
    nodes[id] = { id, type: "table", name: t.name, parentId: null, tableType: t.tableType, data: t.data };
    rootOrder.push(id);
    childOrder[id] = [];
  });
  const payload = { nodes, rootOrder, childOrder, activeNodeId: rootOrder[0] } as unknown as ProjectFilePayload;
  return writePzfx(payload, "2.7.3").report.issues.map((i) => i.message).join("\n");
}
{
  const grouped = pzfxIssues([
    {
      name: "T",
      tableType: "grouped",
      data: { columns: ["Title", "A\nB:Y1", "A\nB:Y2"], rows: [["r1", "1", "2"]] },
    },
  ]);
  check(
    "8a grouped subcolumns of one group count as 1 break title, not 2",
    grouped.includes("1 title with a line break") && !grouped.includes("2 titles with a line break"),
    grouped,
  );
  const sublabel = pzfxIssues([
    { name: "T", tableType: "grouped", data: { columns: ["Title", "A:Y\n1"], rows: [["r1", "1"]] } },
  ]);
  check(
    "8b a break in a grouped subcolumn label alone warns about no title (never written)",
    !sublabel.includes("line break"),
    sublabel,
  );
  const replicates = pzfxIssues([
    {
      name: "T",
      tableType: "column",
      data: { columns: ["Title", "A\nB_1", "A\nB_2"], rows: [["r1", "1", "2"]] },
    },
  ]);
  check(
    "8c replicate subcolumns of one dataset count as 1 break title, not 2",
    replicates.includes("1 title with a line break") && !replicates.includes("2 titles with a line break"),
    replicates,
  );
  const breakOnlyTable = pzfxIssues([
    { name: "\n", tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } },
  ]);
  check(
    "8d break-only table name names the fallback, not blank read-back",
    breakOnlyTable.includes("fallback name") &&
      breakOnlyTable.includes("Imported table") &&
      !breakOnlyTable.includes("reads back blank"),
    breakOnlyTable,
  );
  const breakOnlyDataset = pzfxIssues([
    { name: "T", tableType: "column", data: { columns: ["Title", "\n"], rows: [["r1", "1"]] } },
  ]);
  check(
    "8e break-only dataset title names the fallback, not blank read-back",
    breakOnlyDataset.includes("fallback name") && !breakOnlyDataset.includes("reads back blank"),
    breakOnlyDataset,
  );
  const breakOnlyGroup = pzfxIssues([
    {
      name: "T",
      tableType: "grouped",
      data: { columns: ["Title", "\n:Y1", "\n:Y2"], rows: [["r1", "1", "2"]] },
    },
  ]);
  check(
    "8f break-only group title counts once and names the fallback",
    breakOnlyGroup.includes("1 title with a line break") &&
      breakOnlyGroup.includes("fallback name") &&
      breakOnlyGroup.includes("Group") &&
      !breakOnlyGroup.includes("reads back blank"),
    breakOnlyGroup,
  );
  const dropped = pzfxIssues([
    { name: "My\nTable", tableType: "column", data: { columns: ["Title", "A"], rows: [] } },
    { name: "Good", tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } },
  ]);
  check(
    "8g a left-out table gets no line-break warning",
    dropped.includes("holds no rows; it was left out") && !dropped.includes("line break"),
    dropped,
  );
  const rowTitle = pzfxIssues([
    { name: "T", tableType: "column", data: { columns: ["Title", "A"], rows: [["\n\n", "1"]] } },
  ]);
  check(
    "8h break-only row title still reads back blank (control)",
    rowTitle.includes("1 title with a line break") && rowTitle.includes("holding only line breaks reads back blank"),
    rowTitle,
  );
}

console.log(`\nsweep136/graphs-stats: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
