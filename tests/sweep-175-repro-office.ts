/// <reference types="node" />
// Sweep 175 Lane D pins (repro/office): D1-D14, D16. Written with the
// fixes; UNRUN in the lane (no test/build runs) — the gate runs them.
// Run: node --import tsx tests/sweep-175-repro-office.ts
import { deepStrictEqual, ok, rejects, strictEqual, throws } from "node:assert/strict";
import JSZip from "jszip";
import { formatAnalysisRScript } from "../src/lib/r-script-export";
import { buildOfficeDocument, type OfficeImage } from "../src/lib/office-export";
import {
  extractTiterProjectFromOffice,
  inspectOfficeDocument,
  sha256Hex,
  updateOfficeDocumentGraphs,
} from "../src/lib/office-relink";
import { buildRedactedDiagnosticBundle, scrubSensitiveText } from "../src/lib/redacted-diag";
import { buildColumnarTable, columnarToTableData } from "../src/lib/columnar-table";
import { refreshLinkedWorkbookSheets } from "../src/lib/linked-sheet-refresh";
import { applyCellEditsImmutable } from "../src/lib/table-undo-patch";
import { applySelectiveMerge, diffProjects, stableEq, type ProjectDiffInput } from "../src/lib/project-diff";
import {
  buildProjectProvenance,
  canonicalJson,
  orderNodesDeterministic,
  tableDataToCanonicalCsv,
} from "../src/lib/provenance";
import { buildRoCrateArchive, inspectRoCrateArchive, RO_CRATE_CONTEXT } from "../src/lib/ro-crate";
import { sanitizeFileStem } from "../src/lib/paths";
import type { AnalysisParams } from "../src/stats/types";
import type { ProjectNode, TableData } from "../src/store/types";

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
};
const asParams = (v: unknown) => v as AnalysisParams;
const node = (v: unknown) => v as ProjectNode;

const twoCol: TableData = {
  columns: ["Title", "Control", "Treated"],
  rows: [
    ["1", "10.1", "14.2"],
    ["2", "10.5", "15.1"],
    ["3", "9.8", "13.9"],
    ["4", "10.3", "16.0"],
  ],
};

// D1: summary tables refuse.
await check("D1 summary table R export refuses", () => {
  const summary: TableData = { ...twoCol, summary: "sd" };
  strictEqual(formatAnalysisRScript({ analysisType: "compare-two-groups", data: summary }).supported, false);
  const fmt: TableData = { ...twoCol, groups: 2, replicates: 3, summaryFormat: "mean-sd-n" };
  strictEqual(formatAnalysisRScript({ analysisType: "descriptive-statistics", data: fmt }).supported, false);
});

// D2: silent ignore / mis-map.
await check("D2 effectSizes, invalid enums, conflicts refuse", () => {
  const bad: [string, TableData, unknown][] = [
    ["compare-two-groups", twoCol, { effectSizes: true }],
    ["compare-two-groups", twoCol, { tails: "sideways" }],
    ["compare-two-groups", twoCol, { response: "Control", groupBy: "Treated", sets: ["Control"] }],
    ["correlation", twoCol, { method: "spearmen" }],
    ["correlation", twoCol, { mode: "everything" }],
    ["chi-square", twoCol, { test: "fisher-exact" }],
    ["survival", twoCol, { curveTest: "log-rank" }],
    ["survival", twoCol, { curveTest: "logrank", correction: "bonferroni" }],
    ["linear-regression", twoCol, { ys: ["Treated"], y: "Treated" }],
    ["linear-regression", twoCol, { weights: "1/sd2" }],
    ["nested-anova", twoCol, { posthoc: "fdr", fdrMethod: "bh" }],
  ];
  for (const [type, data, params] of bad) {
    const r = formatAnalysisRScript({
      analysisType: type as never,
      data,
      params: asParams(params),
    });
    strictEqual(r.supported, false, `${type} ${JSON.stringify(params)}`);
  }
});

await check("D2 correlation sets honored; D3 zero-overlap refuses", () => {
  const r = formatAnalysisRScript({
    analysisType: "correlation",
    data: twoCol,
    params: asParams({ method: "pearson", mode: "x-vs-every-y", sets: ["Treated"] }),
  });
  ok(r.supported && r.script.includes("Control vs Treated"));
  const sparse: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["1", "1", null],
      ["2", null, "2"],
      ["3", "3", null],
    ],
  };
  strictEqual(
    formatAnalysisRScript({ analysisType: "correlation", data: sparse, params: asParams({ method: "pearson" }) })
      .supported,
    false,
  );
  const unknown = formatAnalysisRScript({
    analysisType: "correlation",
    data: twoCol,
    params: asParams({ method: "pearson", sets: ["Nope"] }),
  });
  strictEqual(unknown.supported, false);
});

await check("D2 linear yColumn+yReplicates fits the family", () => {
  const xy: TableData = {
    columns: ["Title", "X", "Y", "Y_1"],
    rows: [
      ["1", "1", "2", "20"],
      ["2", "2", "4", "40"],
      ["3", "3", "6", "60"],
    ],
  };
  const r = formatAnalysisRScript({
    analysisType: "linear-regression",
    data: xy,
    params: asParams({ y: "Y", yColumn: 1, yReplicates: 2, forceOrigin: false }),
  });
  ok(r.supported && r.script.includes("20") && r.script.includes("60"));
});

await check("D3 descriptive named-empty refuses; nested unknown refuses, lmer has group p", () => {
  const withEmpty: TableData = {
    columns: ["Title", "A", "B"],
    rows: [
      ["1", "1", null],
      ["2", "2", null],
    ],
  };
  strictEqual(
    formatAnalysisRScript({
      analysisType: "descriptive-statistics",
      data: withEmpty,
      params: asParams({ sets: ["A", "B"] }),
    }).supported,
    false,
  );
  const nested: TableData = {
    columns: ["Title", "A:a1", "A:a2", "B:b1", "B:b2"],
    rows: [
      ["1", "1", "2", "5", "6"],
      ["2", "1.5", "2.5", "5.5", "6.5"],
      ["3", "2", "3", "6", "7"],
    ],
  };
  strictEqual(
    formatAnalysisRScript({
      analysisType: "nested-anova",
      data: nested,
      params: asParams({ posthoc: "none", sets: ["A", "Nope"] }),
    }).supported,
    false,
  );
  const okNested = formatAnalysisRScript({
    analysisType: "nested-anova",
    data: nested,
    params: asParams({ posthoc: "none" }),
  });
  ok(okNested.supported && okNested.script.includes("anova(fit0_ml, fit_ml)"));
});

// Office helpers: real PNG chunk stream.
const crc32 = (bytes: Uint8Array): number => {
  let c = 0xffffffff;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: number[]): number[] => {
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
    ...chunk("IHDR", [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    ...chunk("tEXt", [0x74, 0, tag]),
    ...chunk("IDAT", [0x78, 0x01, 0x01, 0x01, 0x00, 0xfe, 0xff, 0x00, 0x00, 0x01, 0x00, 0x01]),
    ...chunk("IEND", []),
  ]);
const img = (extra: Partial<OfficeImage> = {}): OfficeImage => ({
  png: makePng(1),
  title: "Fig",
  widthPx: 100,
  heightPx: 80,
  dpi: 100,
  ...extra,
});

await check("D4 embeddedData only for embed; traversal names refuse", async () => {
  const pic = await buildOfficeDocument("word", img({
    insert: "picture",
    embeddedData: [{ name: "data.csv", bytes: new TextEncoder().encode("secret") }],
  }));
  const zip = await JSZip.loadAsync(pic);
  ok(!Object.keys(zip.files).some((f) => f.includes("data.csv")));
  await rejects(
    buildOfficeDocument("word", img({
      insert: "embed",
      embeddedData: [{ name: "../../document.xml", bytes: new Uint8Array([1]) }],
    })),
    /bare filename/,
  );
  await rejects(
    buildOfficeDocument("word", img({
      insert: "embed",
      embeddedData: [{ name: "../titer-manifest.json", bytes: new Uint8Array([1]) }],
    })),
    /bare filename/,
  );
});

await check("D5 duplicate graphId refuses at export", async () => {
  const { buildOfficeDocumentMulti } = await import("../src/lib/office-export");
  await rejects(
    buildOfficeDocumentMulti("word", [img({ graphId: "g1" }), img({ graphId: "g1" })]),
    /share graphId/,
  );
});

await check("D6 relink: manifest self-project, image01, header PNG, hash mismatch, no-op", async () => {
  const hlx = new TextEncoder().encode("{}");
  const docx = await buildOfficeDocument("word", img({ insert: "embed", graphId: "g1", projectBytes: hlx }));
  // Tamper: projectFile points at the manifest itself.
  {
    const zip = await JSZip.loadAsync(docx);
    const manifest = JSON.parse(await zip.file("word/embeddings/titer-manifest.json")!.async("string"));
    manifest.projectFile = "titer-manifest.json";
    zip.file("word/embeddings/titer-manifest.json", JSON.stringify(manifest));
    const info = await inspectOfficeDocument(await zip.generateAsync({ type: "uint8array" }));
    ok(info.manifestError?.includes("itself"), info.manifestError);
  }
  // Tamper: image01.png mediaPath.
  {
    const zip = await JSZip.loadAsync(docx);
    const manifest = JSON.parse(await zip.file("word/embeddings/titer-manifest.json")!.async("string"));
    manifest.graphs[0].mediaPath = "word/media/image01.png";
    zip.file("word/embeddings/titer-manifest.json", JSON.stringify(manifest));
    const info = await inspectOfficeDocument(await zip.generateAsync({ type: "uint8array" }));
    ok(info.manifestError, "image01 rejected");
  }
  // Header-only PNG replacement.
  await rejects(
    updateOfficeDocumentGraphs(docx, [{ graphId: "g1", png: makePng(2).slice(0, 24) }]),
    /not a valid PNG/,
  );
  // Project hash mismatch on extract + update.
  {
    const zip = await JSZip.loadAsync(docx);
    zip.file("word/embeddings/titer-project.hlx", new TextEncoder().encode("{\"tampered\":true}"));
    const tampered = await zip.generateAsync({ type: "uint8array" });
    await rejects(extractTiterProjectFromOffice(tampered), /no longer matches the hash/);
    await rejects(updateOfficeDocumentGraphs(tampered, [{ graphId: "g1", png: makePng(2) }]), /no longer matches/);
  }
  // All-unmatched update is an error, not a silent no-op.
  await rejects(updateOfficeDocumentGraphs(docx, [{ graphId: "nope", png: makePng(2) }]), /nothing was changed/);
});

// D7
await check("D7 scrub paths/secrets; excludedCount from data.excluded", () => {
  const cases: [string, string][] = [
    ["/Users/alice/My Documents/Secret Patient.hlx failed", "Secret"],
    ["/Volumes/Lab Drive/cohort data.csv", "cohort"],
    ["/private/var/folders/xx/secret.txt", "secret"],
    ["~/Documents/patient.hlx", "patient"],
    ["~alice/Documents/patient.hlx", "patient"],
    ["\\\\server\\share\\My Documents\\patient.hlx", "patient"],
    ["D:\\Lab Data\\patient.hlx", "patient"],
    ["jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signaturepart", "eyJ"],
    ["github_pat_11ABCDEFG0abcdefghijklmnopqrstuvwxyz", "github_pat"],
    ["glpat-abcdefghijklmnopqrst", "glpat"],
    ["api_key=supersecretvalue", "supersecret"],
    ["password: hunter2secret", "hunter2"],
    ["https://example.com/x?token=abcsecret123&y=1", "abcsecret"],
  ];
  for (const [raw, leak] of cases) {
    const clean = scrubSensitiveText(raw);
    ok(!clean.includes(leak), `${raw} -> ${clean}`);
  }
  const bundle = buildRedactedDiagnosticBundle({
    project: {
      rootOrder: ["t1"],
      childOrder: {},
      nodes: {
        t1: node({
          id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
          data: { columns: ["Title", "A"], rows: [["1", "2"]], excluded: ["0,1", "0,1"] },
        }),
      },
    },
  });
  strictEqual(bundle.projectSummary.tables[0]!.excludedCount, 1);
});

// D8
await check("D8 columnar round-trip keeps metadata, '', ragged", () => {
  const data: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["1", ""],
      ["2", null, "extra"],
      ["3"],
    ],
    groups: 1,
    replicates: 1,
    excluded: ["0,1"],
    summary: "sd",
    cellFormulas: { "0,1": "=1+1" },
  } as TableData;
  const back = columnarToTableData(buildColumnarTable(data));
  deepStrictEqual(back, data);
});

// D9
await check("D9 linked refresh metadata/dup/empty/wide", () => {
  const nodes: Record<string, ProjectNode> = {
    t1: node({
      id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: ["Title", "A"], rows: [["1", "2"]], excluded: ["0,1"], groups: 1 },
    }),
  };
  const binding = [{ nodeId: "t1", sourcePath: "x.xlsx", sheetName: "S" }];
  const res = refreshLinkedWorkbookSheets(nodes, binding, {
    S: { columns: ["Title", "A", "B"], rows: [["1", "3", "wide"]] },
  });
  strictEqual(res.nodes.t1!.data!.excluded?.[0], "0,1");
  strictEqual(res.nodes.t1!.data!.rows[0]![2], "wide");
  throws(
    () => refreshLinkedWorkbookSheets(nodes, [...binding, ...binding], { S: { columns: ["A"], rows: [] } }),
    /Duplicate/,
  );
  const empty = refreshLinkedWorkbookSheets(nodes, binding, { S: { columns: [], rows: [] } });
  strictEqual(empty.deltas[0]!.status, "empty-sheet");
  deepStrictEqual(empty.nodes.t1!.data!.rows, [["1", "2"]]);
});

// D10
await check("D10 undo patch validates batch and cache sync", () => {
  const data: TableData = { columns: ["Title", "A"], rows: [["1", "2"]] };
  throws(() => applyCellEditsImmutable(data, [{ row: 5, col: 1, value: "x" }]), RangeError);
  throws(() => applyCellEditsImmutable(data, [{ row: 0.5, col: 1, value: "x" }]), RangeError);
  const stale = buildColumnarTable({ columns: ["Title", "A"], rows: [["1", "999"]] });
  throws(() => applyCellEditsImmutable(data, [{ row: 0, col: 1, value: "x" }], stale), /stale cache/);
});

// D11/D12
await check("D11 diff trailing row, stableEq, large rows", () => {
  const mk = (rows: (string | null)[][]): ProjectDiffInput => ({
    rootOrder: ["t1"],
    childOrder: {},
    nodes: { t1: node({ id: "t1", type: "table", name: "T", parentId: null, data: { columns: ["Title", "A"], rows } }) },
  });
  strictEqual(diffProjects(mk([["1", "2"]]), mk([["1", "2"], [null, null]])).summary.modified, 1);
  ok(!stableEq(new Date(0), new Date(1)));
  ok(stableEq(new Date(5), new Date(5)));
  ok(!stableEq(/a/g, /a/i));
  ok(stableEq(new Set([{ x: 1 }]), new Set([{ x: 1 }])));
  ok(stableEq(new Map([[{ k: 1 }, { v: 2 }]]), new Map([[{ k: 1 }, { v: 2 }]])));
  const c1: Record<string, unknown> = {}; c1.self = c1;
  const c2: Record<string, unknown> = {}; c2.self = c2;
  ok(stableEq(c1, c2));
  const big = Array.from({ length: 200_000 }, (_, i) => [String(i), "1"]);
  const big2 = big.map((r) => r.slice());
  big2[199_999] = ["x", "2"];
  strictEqual(diffProjects(mk(big), mk(big2)).summary.modified, 1);
});

await check("D12 selective merge drops dangling refs, dedupes orders", () => {
  const base: ProjectDiffInput = {
    rootOrder: ["t1", "t1", "g1"],
    childOrder: { t1: ["g1", "g1"] },
    nodes: {
      t1: node({ id: "t1", type: "table", name: "T", parentId: null, data: { columns: ["Title"], rows: [] } }),
      g1: node({
        id: "g1", type: "graph", name: "G", parentId: "t1",
        sourceTableIds: ["t1", "gone"],
        panels: [{ graphId: "gone2" }, { graphId: "", kind: "blank" }],
      }),
    },
  };
  const incoming: ProjectDiffInput = JSON.parse(JSON.stringify(base));
  incoming.nodes.t1!.name = "T2";
  const res = applySelectiveMerge(base, incoming, { t1: "accept" });
  deepStrictEqual(res.merged.nodes.g1!.sourceTableIds, ["t1"]);
  strictEqual(res.merged.nodes.g1!.panels!.length, 1);
  ok(res.droppedRefs.includes("g1:gone") && res.droppedRefs.includes("g1:gone2"));
  deepStrictEqual(res.merged.rootOrder, ["t1"]);
  deepStrictEqual(res.merged.childOrder.t1, ["g1"]);
});

// D13/D14 provenance + CSV
await check("D13 canonical collisions, otherNodes, ordering, excluded dup", async () => {
  ok(canonicalJson("^@NaN") !== canonicalJson(NaN));
  ok(canonicalJson("\u0000NaN") !== canonicalJson(NaN));
  ok(canonicalJson(-0) !== canonicalJson(0));
  ok(canonicalJson(new Date(0)) !== canonicalJson({}));
  ok(canonicalJson(new Set([1, 2])) === canonicalJson(new Set([2, 1])));
  throws(() => { const c: Record<string, unknown> = {}; c.self = c; canonicalJson(c); }, /circular/);
  const project = {
    rootOrder: ["t1"],
    childOrder: { t1: ["a1"], a1: ["g1"] },
    nodes: {
      t1: node({ id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
        data: { columns: ["Title", "A"], rows: [["1", "2"]], excluded: ["0,1", "0,1"] } }),
      a1: node({ id: "a1", type: "analysis", name: "A", parentId: "t1", analysisType: "anova" }),
      g1: node({ id: "g1", type: "graph", name: "G", parentId: "a1", graphType: "bar" }),
      f1: node({ id: "f1", type: "figure", name: "F", parentId: null }),
    },
  };
  deepStrictEqual(orderNodesDeterministic(project).map((n) => n.id), ["t1", "a1", "g1", "f1"]);
  const prov = await buildProjectProvenance(project, { generatedAt: "2026-12-25T00:00:00Z" });
  strictEqual(prov.tables[0]!.excludedCells, 1);
  deepStrictEqual(prov.otherNodes.map((n) => n.id), ["f1"]);
});

await check("D14 canonical CSV formula/ragged/null", () => {
  const csv = tableDataToCanonicalCsv({
    columns: ["Title", "A"],
    rows: [
      ["=cmd", ""],
      ["-5", null],
      ["@SUM(A1)", "x", "wide"],
      ["short"],
    ],
  });
  const lines = csv.trimEnd().split("\n");
  ok(lines[1]!.startsWith("'=cmd"), lines[1]);
  ok(lines[1]!.endsWith(',""'), lines[1]);
  ok(lines[2]!.startsWith("-5,"), lines[2]);
  ok(lines[3]!.includes("wide"), lines[3]);
  strictEqual(lines[4], "short");
});

// D14 ro-crate
const rawZip = (entries: [string, string][]): Uint8Array => {
  const enc = new TextEncoder();
  const parts: number[] = [];
  const central: number[] = [];
  for (const [name, text] of entries) {
    const nameB = enc.encode(name);
    const dataB = enc.encode(text);
    const crc = crc32(dataB);
    const off = parts.length;
    const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
    const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
    parts.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(dataB.length), ...u32(dataB.length), ...u16(nameB.length), ...u16(0),
      ...nameB, ...dataB);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0),
      ...u32(crc), ...u32(dataB.length), ...u32(dataB.length), ...u16(nameB.length),
      ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off), ...nameB);
  }
  const u16 = (v: number) => [v & 0xff, (v >>> 8) & 0xff];
  const u32 = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, (v >>> 24) & 0xff];
  const cdOff = parts.length;
  parts.push(...central, ...u32(0x06054b50), ...u16(0), ...u16(0),
    ...u16(entries.length), ...u16(entries.length), ...u32(central.length), ...u32(cdOff), ...u16(0));
  return new Uint8Array(parts);
};
const crateMeta = async (files: [string, string][]) =>
  JSON.stringify({
    "@context": RO_CRATE_CONTEXT,
    "@graph": [
      { "@id": "./", "@type": "Dataset", hasPart: files.map(([id]) => ({ "@id": id })) },
      ...(await Promise.all(files.map(async ([id, text]) => ({
        "@id": id, "@type": "File",
        sha256: await sha256Hex(new TextEncoder().encode(text)),
        contentSize: String(new TextEncoder().encode(text).length),
      })))),
    ],
  });

await check("D14 ro-crate verifier ./, %-encoded, case-dup, dup entries; extra conflicts", async () => {
  const meta = await crateMeta([["./data%20file.txt", "hi"]]);
  const good = rawZip([["ro-crate-metadata.json", meta], ["data file.txt", "hi"]]);
  strictEqual((await inspectRoCrateArchive(good)).valid, true);
  const dupMeta = await crateMeta([["a.txt", "hi"]]);
  const dup = rawZip([["ro-crate-metadata.json", dupMeta], ["a.txt", "hi"], ["a.txt", "hi"]]);
  strictEqual((await inspectRoCrateArchive(dup)).valid, false);
  const caseMeta = await crateMeta([["A.txt", "hi"], ["a.txt", "hi"]]);
  const caseDup = rawZip([["ro-crate-metadata.json", caseMeta], ["A.txt", "hi"], ["a.txt", "hi"]]);
  strictEqual((await inspectRoCrateArchive(caseDup)).valid, false);
  const travMeta = await crateMeta([["%2e%2e/evil.txt", "hi"]]);
  const trav = rawZip([["ro-crate-metadata.json", travMeta], ["evil.txt", "hi"]]);
  strictEqual((await inspectRoCrateArchive(trav)).valid, false);
  const project = {
    rootOrder: ["t1"],
    childOrder: {},
    nodes: { t1: node({ id: "t1", type: "table", name: "T", parentId: null, tableType: "column",
      data: { columns: ["Title", "A"], rows: [["1", "2"]] } }) },
  };
  await rejects(
    buildRoCrateArchive(project, { extraFiles: [
      { path: "notes", content: "x", encodingFormat: "text/plain" },
      { path: "notes/a.txt", content: "y", encodingFormat: "text/plain" },
    ] }),
    /conflicts/,
  );
});

// D16
await check("D16 stem sanitization caps and strips paths", () => {
  const stem = sanitizeFileStem("../../etc/evil", "Titer Project");
  ok(!stem.includes("/") && !stem.includes("\\"));
  ok(sanitizeFileStem("x".repeat(500), "Titer Project").length <= 200);
});

console.log(`\n${passed}/${passed} checks passed.`);
