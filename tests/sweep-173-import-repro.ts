/// <reference types="node" />
// Sweep 173 lane B pins: plate import/map, multi-sheet xlsx, office
// embed/relink, R script export, RO-Crate/provenance, project diff/merge,
// script preview. Written UNRUN in the sweep lane (no test runs there);
// the gate runs them.
// Run: node --import tsx tests/sweep-173-import-repro.ts
import { deepStrictEqual, ok, rejects, strictEqual, throws } from "node:assert/strict";
import JSZip from "jszip";
import { applyMultiGridPlateToRows, detectAllPlateGrids, plateRowLabel } from "../src/lib/plate-reader";
import { mergePlateWithMap, parsePlateMapGrid } from "../src/lib/plate-map";
import { parseXlsxSheets } from "../src/lib/tabular-import";
import { buildOfficeDocument, buildOfficeDocumentMulti } from "../src/lib/office-export";
import { inspectOfficeDocument, updateOfficeDocumentGraphs } from "../src/lib/office-relink";
import { formatAnalysisRScript } from "../src/lib/r-script-export";
import { buildProjectProvenance, tableDataSha256 } from "../src/lib/provenance";
import { buildRoCrateArchive, inspectRoCrateArchive, safeArchiveSegment } from "../src/lib/ro-crate";
import { parseProjectText } from "../src/lib/project-file";
import {
  applySelectiveMerge,
  diffProjects,
  formatProjectDiffMarkdown,
  stableEq,
  type ProjectDiffInput,
} from "../src/lib/project-diff";
import { formatScriptPreviewMarkdown, previewScriptExecution } from "../src/lib/script-preview";
import type { ProjectNode, TableData } from "../src/store/types";
import type { AnalysisParams } from "../src/stats/types";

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

function grid(title: string, rowCount: number, colCount: number, value = "1"): string[][] {
  const out: string[][] = [[title], ["", ...Array.from({ length: colCount }, (_, i) => String(i + 1))]];
  for (let r = 0; r < rowCount; r++) {
    out.push([plateRowLabel(r), ...Array.from({ length: colCount }, () => value)]);
  }
  return out;
}

const mapGrid = (cells: string[][]): string[][] => [
  ["", ...cells[0]!.map((_, i) => String(i + 1))],
  ...cells.map((row, r) => [plateRowLabel(r), ...row]),
];

// B2: union of wells + label dedup against the final set.
await check("B2 multi-grid union keeps 384 rows after a 96 grid; labels never collide", () => {
  const rows = [...grid("X", 8, 12), [""], ...grid("X (2)", 16, 24), [""], ...grid("X", 8, 12)];
  const mapped = applyMultiGridPlateToRows(rows);
  strictEqual(mapped.rows.length, 1 + 16 * 24);
  strictEqual(mapped.rows.at(-1)![0], "P24");
  const labels = mapped.rows[0]!.slice(1);
  strictEqual(new Set(labels).size, labels.length);
});

// B21: 1536-well AA-AF rows import whole; first-grid search bound unified.
await check("B21 1536-well grid (32 rows A-AF) imports; late first grid refused by both detectors", () => {
  const rows = grid("Big", 32, 48);
  const grids = detectAllPlateGrids(rows);
  strictEqual(grids.length, 1);
  strictEqual(grids[0]!.rowLetters.at(-1), "AF");
  const late = [...Array.from({ length: 30 }, () => ["preamble"]), ...grid("Late", 8, 12)];
  strictEqual(detectAllPlateGrids(late).length, 0);
});

// B3: anchored role regexes + b.
await check("B3 Study/DrugBlk/Blanket are samples; b is blank; Std is standard", () => {
  const map = parsePlateMapGrid(
    mapGrid([
      ["Study:10", "DrugBlk:5", "Blanket:5", "b"],
      ["Std:100", "blank", "Ctrl:1", "Vehicle:1"],
      ["DrugA:1", "DrugA:2", "DrugA:3", "DrugA:4"],
    ]),
  );
  strictEqual(map.wells["A1"]!.role, "sample");
  strictEqual(map.wells["A2"]!.role, "sample");
  strictEqual(map.wells["A3"]!.role, "sample");
  strictEqual(map.wells["A4"]!.role, "blank");
  strictEqual(map.wells["B1"]!.role, "standard");
  strictEqual(map.wells["B3"]!.role, "control");
});

// B4: geometry mismatch, dropped wells noted, zero entries throw, conc grid checked.
await check("B4 plate-map geometry/drops/zero/conc validation", () => {
  const reader = grid("Read", 8, 12);
  const smallMap = parsePlateMapGrid(
    mapGrid([
      ["blank", "DrugA:10", "DrugA:10", "DrugA:10"],
      ["DrugA:1", "DrugA:1", "DrugA:1", "DrugA:1"],
      ["DrugA:0", "DrugA:0", "DrugA:0", "DrugA:0"],
    ]),
  );
  throws(() => mergePlateWithMap(reader, smallMap), /geometry/);

  const blankReader = grid("Read", 3, 4, "");
  const map = parsePlateMapGrid(
    mapGrid([
      ["blank", "DrugA:10", "DrugA:10", "DrugA"],
      ["DrugA:1", "DrugA:1", "DrugA:1", "DrugA:1"],
      ["DrugA:0", "DrugA:0", "DrugA:0", "DrugA:0"],
    ]),
  );
  throws(() => mergePlateWithMap(blankReader, map), /No mapped wells/);

  const partial = grid("Read", 3, 4);
  partial[2]![2] = ""; // A2 blank reading -> dropped, noted
  const merged = mergePlateWithMap(partial, map);
  ok(merged.notes.some((n) => n.includes("dropped") && n.includes("A2")));
  ok(merged.notes.some((n) => n.includes("without a concentration")));

  const conc = mapGrid([
    ["9", "9", "9", "9"],
    ["9", "9", "9", "9"],
    ["9", "9", "9", "9"],
  ]);
  const withConc = parsePlateMapGrid(
    mapGrid([
      ["blank", "DrugA", "DrugA", "DrugA"],
      ["DrugA", "DrugA", "DrugA", "DrugA"],
      ["DrugA", "DrugA", "DrugA", "DrugA"],
    ]),
    conc,
  );
  strictEqual(withConc.wells["A1"]!.concentration, undefined); // blank stays blank
  strictEqual(withConc.wells["A2"]!.concentration, 9);
  throws(
    () =>
      parsePlateMapGrid(
        mapGrid([
          ["DrugA", "DrugA", "DrugA", "DrugA"],
          ["DrugA", "DrugA", "DrugA", "DrugA"],
          ["DrugA", "DrugA", "DrugA", "DrugA"],
        ]),
        mapGrid([["x", "1", "1", "1"], ["1", "1", "1", "1"], ["1", "1", "1", "1"]]),
      ),
    /not a number/,
  );
});

// B5: empty selection rejected, skipped deduped, all-missing throws.
await check("B5 parseXlsxSheets rejects empty/all-missing, dedups skipped", async () => {
  const zip = new JSZip();
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="One" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>`,
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>`,
  );
  const bytes = await zip.generateAsync({ type: "uint8array" });
  await rejects(() => parseXlsxSheets(bytes, []), /No sheets/);
  await rejects(() => parseXlsxSheets(bytes, ["Nope", "Nope"]), /None of the selected/);
  const res = await parseXlsxSheets(bytes, ["One", "One", "Nope", "Nope"]);
  deepStrictEqual(res.skipped, ["Nope"]);
  strictEqual(res.sheets.length, 1);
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
const img = (tag: number, extra: object = {}) => ({
  png: makePng(tag),
  title: `Fig ${tag}`,
  widthPx: 600,
  heightPx: 400,
  dpi: 300,
  insert: "embed" as const,
  ...extra,
});

// B8: conflicts error; hashes + version populated.
await check("B8 office export conflicts error and manifest carries hashes/version", async () => {
  await rejects(
    () =>
      buildOfficeDocumentMulti("word", [
        img(1, { graphId: "g1", projectBytes: new Uint8Array([1]) }),
        img(2, { graphId: "g2", projectBytes: new Uint8Array([2]) }),
      ]),
    /different project snapshots/,
  );
  await rejects(
    () =>
      buildOfficeDocument(
        "word",
        img(1, {
          graphId: "g1",
          projectBytes: new Uint8Array([1]),
          embeddedData: [{ name: "titer-project.hlx", bytes: new Uint8Array([9]) }],
        }),
      ),
    /already contains/,
  );
  const docx = await buildOfficeDocument(
    "word",
    img(1, { graphId: "g1", projectBytes: new TextEncoder().encode("{}") }),
  );
  const info = await inspectOfficeDocument(docx);
  ok(info.manifest?.titerVersion);
  ok(/^[0-9a-f]{64}$/.test(info.manifest?.projectSha256 ?? ""));
  ok(/^[0-9a-f]{64}$/.test(info.graphs[0]?.imageSha256 ?? ""));
  deepStrictEqual(info.hashMismatches, []);
});

// B6/B7: hostile manifest paths rejected, no cross-key fallback, invalid
// manifest not replaced, hash mismatch reported, truncated PNG refused.
await check("B6/B7 office relink manifest validation and matching", async () => {
  const docx = await buildOfficeDocument(
    "word",
    img(1, { graphId: "g1", projectBytes: new TextEncoder().encode("{}") }),
  );
  const zip = await JSZip.loadAsync(docx);
  const manifest = JSON.parse(await zip.file("word/embeddings/titer-manifest.json")!.async("string"));
  manifest.graphs[0].mediaPath = "word/document.xml";
  zip.file("word/embeddings/titer-manifest.json", JSON.stringify(manifest));
  const hostile = await zip.generateAsync({ type: "uint8array" });
  const info = await inspectOfficeDocument(hostile);
  strictEqual(info.manifest, null);
  ok(info.manifestError?.includes("mediaPath"));
  await rejects(() => updateOfficeDocumentGraphs(hostile, [{ graphId: "g1", png: makePng(2) }]), /invalid/);

  // Sweep 175 D6: an all-unmatched relink is a loud refusal, not a
  // silent no-op success.
  await rejects(
    () => updateOfficeDocumentGraphs(docx, [{ graphId: "no-such-graph", imageIndex: 1, png: makePng(2) }]),
    /No graph update matched.*no-such-graph/,
  );

  const tampered = await JSZip.loadAsync(docx);
  tampered.file("word/media/image1.png", makePng(7));
  const tamperedBytes = await tampered.generateAsync({ type: "uint8array" });
  const tamperedInfo = await inspectOfficeDocument(tamperedBytes);
  deepStrictEqual(tamperedInfo.hashMismatches, ["word/media/image1.png"]);
  await rejects(
    () => updateOfficeDocumentGraphs(tamperedBytes, [{ graphId: "g1", png: makePng(2) }]),
    /no longer matches/,
  );

  const truncated = makePng(3).slice(0, 16);
  await rejects(() => updateOfficeDocumentGraphs(docx, [{ graphId: "g1", png: truncated }]), /not a valid PNG/);
});

// B9/B10/B11/B12/B13/B22: R script export.
const grouped: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
  rows: [
    ["1", "1", "2", "5", "6"],
    ["2", "2", "3", "6", "7"],
    ["3", "3", "4", "7", "8"],
  ],
  groups: 2,
  replicates: 2,
};
const scriptOf = (r: ReturnType<typeof formatAnalysisRScript>): string => {
  if (!r.supported) throw new Error(`expected supported, got: ${r.reason}`);
  return r.script;
};

await check("B9 grouped replicates pool into groups (not columns)", () => {
  const s = scriptOf(
    formatAnalysisRScript({
      analysisType: "compare-two-groups",
      data: grouped,
      params: { paired: false, gaussian: true, equalVariance: true, ratio: false, tails: "two-sided" } as AnalysisParams,
    }),
  );
  ok(s.includes("g1 <- c(1, 2, 3, 2, 3, 4)"), s);
  ok(s.includes("g2 <- c(5, 6, 7, 6, 7, 8)"), s);
});

await check("B10 params implemented or refused, never silently different", () => {
  const threeGroups: TableData = {
    columns: ["Title", "A", "B", "C"],
    rows: [["1", "1", "5", "9"], ["2", "2", "6", "10"], ["3", "3", "7", "11"], ["4", "4", "8", "12"]],
  };
  const sidak = scriptOf(
    formatAnalysisRScript({
      analysisType: "anova",
      data: threeGroups,
      params: { posthoc: "sidak" } as AnalysisParams,
    }),
  );
  ok(sidak.includes("1 - (1 - p)^length(p)"));
  ok(!sidak.includes('p.adjust.method = "holm"'));
  const gh = formatAnalysisRScript({
    analysisType: "anova",
    data: threeGroups,
    params: { posthoc: "games-howell" } as AnalysisParams,
  });
  strictEqual(gh.supported, false);
  const welchPosthoc = formatAnalysisRScript({
    analysisType: "anova",
    data: threeGroups,
    params: { posthoc: "tukey", equalSd: false } as AnalysisParams,
  });
  strictEqual(welchPosthoc.supported, false);
  const kw = formatAnalysisRScript({
    analysisType: "kruskal-wallis",
    data: threeGroups,
    params: { posthoc: "dunn" } as AnalysisParams,
  });
  strictEqual(kw.supported, false);
  const oneSample = scriptOf(
    formatAnalysisRScript({
      analysisType: "one-sample-t",
      data: threeGroups,
      params: { hypotheticalValue: 0, tails: "two-sided", gaussian: true } as AnalysisParams,
    }),
  );
  strictEqual((oneSample.match(/t\.test\(x\d/g) ?? []).length, 3);
  const ratio = scriptOf(
    formatAnalysisRScript({
      analysisType: "compare-two-groups",
      data: { columns: ["Title", "Before", "After"], rows: [["1", "2", "4"], ["2", "3", "9"]] },
      params: { paired: true, gaussian: true, equalVariance: false, ratio: true, tails: "two-sided" } as AnalysisParams,
    }),
  );
  ok(ratio.includes("log(g1) - log(g2)"));
});

await check("B11/B12/B13/B22 safe names, validation, sanitizing, install guard", () => {
  const dup: TableData = {
    columns: ["Title", "if", "if"],
    rows: [["1", "1", "10"], ["2", "2", "20"], ["3", "3", "30"]],
  };
  const corr = scriptOf(
    formatAnalysisRScript({ analysisType: "correlation", data: dup, params: { method: "pearson" } as AnalysisParams }),
  );
  ok(corr.includes("if_ =") || corr.includes("if_2"), corr);
  const chi = formatAnalysisRScript({
    analysisType: "chi-square",
    data: { columns: ["Title", "A", "B"], rows: [["1", "5", ""], ["2", "3", "4"]] },
    params: {} as AnalysisParams,
  });
  strictEqual(chi.supported, false);
  const rocSame = formatAnalysisRScript({
    analysisType: "roc-curve",
    data: { columns: ["Title", "Truth", "Score"], rows: [["1", "0", "0.1"], ["2", "1", "0.9"]] },
    params: { truth: "Score", score: "Score" } as AnalysisParams,
  });
  strictEqual(rocSame.supported, false);
  const survEmpty = formatAnalysisRScript({
    analysisType: "survival",
    data: { columns: ["Title", "Time", "A"], rows: [["1", "", ""]] },
    params: { curveTest: "logrank", correction: "none" } as AnalysisParams,
  });
  strictEqual(survEmpty.supported, false);
  const shapiro = formatAnalysisRScript({
    analysisType: "shapiro-wilk",
    data: { columns: ["Title", "A"], rows: [["1", "5"], ["2", "5"], ["3", "5"]] },
    params: { test: "shapiro-wilk" } as AnalysisParams,
  });
  strictEqual(shapiro.supported, false);
  const injected = scriptOf(
    formatAnalysisRScript({
      analysisType: "descriptive-statistics",
      data: grouped,
      appVersion: "1.0\nsystem('rm -rf /')",
    }),
  );
  ok(!injected.includes("\nsystem("));
  const muBad = formatAnalysisRScript({
    analysisType: "one-sample-t",
    data: grouped,
    params: { hypotheticalValue: Infinity, tails: "two-sided", gaussian: true } as AnalysisParams,
  });
  strictEqual(muBad.supported, false);
  const roc = scriptOf(
    formatAnalysisRScript({
      analysisType: "roc-curve",
      data: { columns: ["Title", "Truth", "Score"], rows: [["1", "0", "0.1"], ["2", "1", "0.9"]] },
      params: { positive: 1 } as AnalysisParams,
    }),
  );
  ok(roc.includes("install.packages"));
  ok(roc.includes("packageVersion"));
});

// B14/B15/B16/B17: provenance + RO-Crate.
const project = {
  filePath: "/home/someone/secret/assay.hlx",
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Dose",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "A", "B"],
        rows: [["1", "1", "2"], ["2", "3"]],
        groups: 2,
        replicates: 1,
        excluded: ["0,1"],
        cellFormulas: { "1,1": "=A1" },
      },
    } as unknown as ProjectNode,
  },
};

await check("B15 provenance counts data.excluded and hashes full TableData", async () => {
  const prov = await buildProjectProvenance(project, { generatedAt: "2026-12-25T00:00:00Z" });
  strictEqual(prov.tables[0]!.excludedCells, 1);
  const base = project.nodes.t1.data as unknown as TableData;
  const h1 = await tableDataSha256(base);
  ok(h1 !== (await tableDataSha256({ ...base, excluded: [] })));
  ok(h1 !== (await tableDataSha256({ ...base, groups: 1 })));
  ok(h1 !== (await tableDataSha256({ ...base, rows: [["1", "1", "2"], ["2", "3", null]] })));
});

await check("B14/B16/B17 RO-Crate project.hlx round-trips, no filePath, verifier strict", async () => {
  const res = await buildRoCrateArchive(project, { generatedAt: "2026-12-25T00:00:00Z" });
  const zip = await JSZip.loadAsync(res.bytes);
  const hlx = await zip.file("project.hlx")!.async("string");
  ok(!hlx.includes("secret"));
  const parsed = parseProjectText(hlx);
  ok(!("error" in parsed));
  if (!("error" in parsed)) ok(parsed.project.nodes["t1"]);
  const inspection = await inspectRoCrateArchive(res.bytes);
  strictEqual(inspection.valid, true, inspection.errors.join("; "));
  const license = res.manifest["@graph"].find((e) => String(e["@id"]).includes("spdx"));
  ok(license);
  strictEqual(safeArchiveSegment("", "../../evil").includes(".."), false);
  await rejects(
    () =>
      buildRoCrateArchive(project, {
        generatedAt: "not-a-date",
      }),
    /Invalid generatedAt/,
  );
  await rejects(
    () =>
      buildRoCrateArchive(project, {
        generatedAt: "2026-12-25T00:00:00Z",
        extraFiles: [{ path: "/etc/passwd", content: "x", encodingFormat: "text/plain" }],
      }),
    /Unsafe archive path/,
  );
  // Undeclared extra entry + @type array form.
  const zip2 = await JSZip.loadAsync(res.bytes);
  zip2.file("smuggled.txt", "boo");
  const meta = JSON.parse(await zip2.file("ro-crate-metadata.json")!.async("string"));
  meta["@graph"] = meta["@graph"].map((e: Record<string, unknown>) =>
    e["@type"] === "File" ? { ...e, "@type": ["File"] } : e,
  );
  meta["@graph"].push(null);
  zip2.file("ro-crate-metadata.json", JSON.stringify(meta));
  const bad = await inspectRoCrateArchive(await zip2.generateAsync({ type: "uint8array" }));
  strictEqual(bad.valid, false);
  ok(bad.errors.some((e) => e.includes("Undeclared")));
  ok(bad.errors.some((e) => e.includes("not an entity")));
  strictEqual(bad.checkedFiles.length, inspection.checkedFiles.length);
});

// B18/B19: project diff + selective merge.
const node = (id: string, extra: object = {}): ProjectNode =>
  ({ id, type: "table", name: id, parentId: null, ...extra }) as unknown as ProjectNode;

await check("B18 diff sees type/data/order/rename-to-empty/duplicate columns; stableEq sane", () => {
  ok(stableEq({ a: 1, b: 2 }, { b: 2, a: 1 }));
  ok(stableEq(NaN, NaN));
  ok(!stableEq(Infinity, null));
  const base: ProjectDiffInput = {
    nodes: {
      t1: node("t1", { data: { columns: ["Title", "A"], rows: [["1", "1"]] } }),
      t2: node("t2"),
    },
    rootOrder: ["t1", "t2"],
    childOrder: {},
  };
  const incoming: ProjectDiffInput = {
    nodes: {
      t1: node("t1", {
        name: "",
        data: { columns: ["Title", "A", "A"], rows: [["1", "1"]], excluded: ["0,1"], groups: 2, replicates: 1 },
      }),
      t2: node("t2", { type: "graph" }),
    },
    rootOrder: ["t2", "t1"],
    childOrder: {},
  };
  const report = diffProjects(base, incoming);
  strictEqual(report.orderChanged, true);
  const t1 = report.nodes.find((n) => n.id === "t1")!;
  strictEqual(t1.kind, "modified");
  strictEqual(t1.renamedFrom, "t1");
  deepStrictEqual(t1.addedColumns, ["A"]);
  ok(t1.changedKeys?.includes("data.excluded"));
  ok(t1.changedKeys?.includes("data.groups"));
  const t2 = report.nodes.find((n) => n.id === "t2")!;
  strictEqual(t2.kind, "modified");
  ok(t2.changedKeys?.includes("type"));
  ok(formatProjectDiffMarkdown(report).includes("Order"));
});

await check("B19 merge reparents orphans visibly and preserves incoming position", () => {
  const base: ProjectDiffInput = {
    nodes: {
      parent: node("parent"),
      child: node("child", { type: "analysis", parentId: "parent" }),
      other: node("other"),
    },
    rootOrder: ["parent", "other"],
    childOrder: { parent: ["child"] },
  };
  const incoming: ProjectDiffInput = {
    nodes: {
      child: node("child", { type: "analysis", parentId: "parent" }),
      other: node("other"),
      fresh: node("fresh"),
    },
    rootOrder: ["fresh", "other"],
    childOrder: {},
  };
  const res = applySelectiveMerge(base, incoming, { parent: "accept", fresh: "accept" });
  deepStrictEqual(res.reparentedIds, ["child"]);
  strictEqual(res.merged.nodes["child"]!.parentId, null);
  ok(res.merged.rootOrder.includes("child"));
  strictEqual(res.merged.rootOrder[0], "fresh"); // incoming position, not appended
});

// B20: script preview counting, error shape, markdown escape.
await check("B20 preview counts columns and cells; error previewDoc null; markdown escaped", () => {
  const doc = {
    nodes: {
      t1: node("t1", { name: "Data", data: { columns: ["Title", "A"], rows: [["1", "1"]] } }),
    },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: null,
  };
  const bad = previewScriptExecution(doc as never, "NoSuchCommand xyz");
  strictEqual(bad.ok, false);
  strictEqual(bad.previewDoc, null);
  const md = formatScriptPreviewMarkdown({
    ok: true,
    stopped: false,
    created: [{ id: "x`y", kind: "created", nodeType: "table", name: "**evil**", details: ["a|b"] }],
    modified: [],
    deleted: [],
    effects: [],
    log: [],
    summary: "s",
    previewDoc: null,
  });
  ok(md.includes("\\*\\*evil\\*\\*"));
  ok(!md.includes("**evil**"));
});

console.log(`\n${checks - failures}/${checks} checks passed.`);
if (failures > 0) process.exit(1);
