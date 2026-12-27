// `.prism` import tests — plan prism-format-work, regression tests C-01, C-02,
// C-08, C-10, C-11 (plus the post-rebase survival-type regression).
//
//   C-01  demo file: 14 tables, 2 analyses (4PL → 2 nodes, survival → 1 node),
//         report lists 17 graphs + 1 layout not transferred
//   C-02  cell-by-cell diff of every imported table vs its source `data.csv`
//         (expectations from tests/prism-layout-spec.ts — an independent
//         implementation of the vault spec, never the converter's own walk)
//   C-08  checksum: the source file is byte-identical before and after
//   C-10  transfer-report honesty: exact counts, "not transferred" for
//         graphs/layouts, no "100% compatible" claim anywhere
//   C-11  corrupt `.prism` (truncated zip; document.json deleted; non-ZIP):
//         plain-language error, no crash, no partial project
//
// Corpus: the demo file lives in tests/testdata/prism/ (a copy of the public
// prism2R demo; the original stays in ~/workspace/helix/test-corpus/ — Mansi's
// files are never test material). A wider sweep runs when
// PRISM_TEST_CORPUS_PRISM10 points at a directory of public `.prism` files
// (the 66-file corpus on branch feat/prism-converter-cli): every file must
// convert and round-trip through Helix's own parser with zero error issues,
// except the two known rejects (empty.prism, cloud-verification-mdp).
// `npm test` runs the demo checks; without the corpus env the sweep
// fails loudly (seq 700) unless TITER_ALLOW_MISSING_CORPUS=1 takes the
// explicit labelled skip, counted as skipped in the summary.
//
// Ported from the standalone converter CLI's verify.ts (branch
// feat/prism-converter-cli), adapted to the app: the survival analysis node
// is `analysisType: "survival"` with `{ curveTest: "logrank", correction:
// "holm" }` (the Nov 10 rebase dropped the CLI's "survival-log-rank" key),
// and Prism survival tables import as Helix tableType `"survival"`.
/// <reference types="node" />
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { parseProjectFile, serializeProjectFile } from "../src/lib/project-file";
import { convertPrism, formatReport, type ConvertResult } from "../src/lib/prism";
import { runAnalysis } from "../src/stats/index";
import { startR } from "../src/stats/webr";
import { buildPrism } from "../converter/tests/build-prism";
import { parseCsv } from "../src/lib/prism-csv";
import { detectThousandsMode, expectedRows, resolveLayout, type SetJson } from "./prism-layout-spec";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const DEMO = join(HERE, "testdata", "prism", "prism2R-demo_dataset.prism");

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail: string) {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name} — ${detail}`);
  if (!ok) failures++;
}
// Seq 700: a check that did not run is counted here and named in the
// summary — never folded into the pass count.
let skips = 0;
function skip(name: string, detail: string) {
  skips++;
  console.log(`SKIP ${name} — ${detail}`);
}

const input = await readFile(DEMO);
const beforeHash = createHash("sha256").update(input).digest("hex");
const zip = await JSZip.loadAsync(input);
const text = async (p: string) => (await zip.file(p)?.async("string")) ?? null;
const json = async <T>(p: string): Promise<T> => JSON.parse((await text(p)) as string) as T;

const doc = await json<{
  sheets: { data: string[]; graphs: string[]; layouts: string[]; analyses: string[]; info: string[] };
  sheetAttributesMap: Record<string, { title?: string }>;
}>("document.json");

let result: ConvertResult;
try {
  result = await convertPrism(new Uint8Array(input), "prism2R-demo_dataset.prism");
  check(
    "P1 convert",
    true,
    `no error; ${result.report.tables.length} tables, ${result.report.analyses.length} analysis nodes`,
  );
} catch (err) {
  check("P1 convert", false, err instanceof Error ? err.message : String(err));
  process.exit(1);
}
const { project, report } = result;
const tables = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table");
const tableByName = new Map<string, (typeof tables)[number][]>();
for (const t of tables) {
  const list = tableByName.get(t.name) ?? [];
  list.push(t);
  tableByName.set(t.name, list);
}

// P2 (C-01): 14 tables, document order, exact titles.
const expectedTitles = doc.sheets.data.map((uid) => doc.sheetAttributesMap[uid]?.title ?? "");
check(
  "P2 tables",
  tables.length === 14 && tables.map((t) => t.name).join("|") === expectedTitles.join("|"),
  `${tables.length} tables; order ${tables.map((t) => t.name).join(" / ")}`,
);

// P3 + P4 (C-02): dims + cell-by-cell vs source CSVs. Expectations come from
// tests/prism-layout-spec.ts (the independent builder), per sheet.
let v4cells = 0;
let v4bad: string[] = [];
let thousandsMode = false;
for (const path of Object.keys(zip.files)) {
  if (!/^data\/tables\/[^/]+\/data\.csv$/.test(path)) continue;
  const csvFile = zip.file(path);
  if (!csvFile) continue;
  if (detectThousandsMode(parseCsv(await csvFile.async("string")))) {
    thousandsMode = true;
    break;
  }
}
for (const sheetUid of doc.sheets.data) {
  const sheet = await json<{
    title?: string;
    table: {
      uid: string;
      format: string;
      dataFormat: string;
      replicatesCount?: number;
      dataSets: string[];
      xDataSet?: string;
      rowTitlesDataSet?: string;
    };
  }>(`data/sheets/${sheetUid}/sheet.json`);
  const csvText = (await text(`data/tables/${sheet.table.uid}/data.csv`)) as string;
  let csv = parseCsv(csvText);
  const contentRaw = await json<{ numberOfColumns?: number; numberOfRows?: number }>(
    `data/tables/${sheet.table.uid}/content.json`,
  ).catch(() => null);
  const content = {
    numberOfColumns: contentRaw?.numberOfColumns ?? csv[0]?.length ?? 0,
    numberOfRows: contentRaw?.numberOfRows ?? csv.length,
  };
  if (csv.length > content.numberOfRows) csv = csv.slice(0, content.numberOfRows);
  while (csv.length < content.numberOfRows) csv.push([]);
  const setJsons = await Promise.all(
    sheet.table.dataSets.map((u) => json<SetJson>(`data/sets/${u}.json`).catch(() => null)),
  );
  const xJson = sheet.table.xDataSet
    ? await json<SetJson>(`data/sets/${sheet.table.xDataSet}.json`).catch(() => null)
    : null;
  const layoutInput = {
    format: sheet.table.format,
    dataFormat: sheet.table.dataFormat,
    replicatesCount: sheet.table.replicatesCount,
    hasTitleCol: sheet.table.rowTitlesDataSet != null,
    declaredCols: content.numberOfColumns,
    declaredRows: content.numberOfRows,
    xPresent: sheet.table.xDataSet !== undefined,
    xJson,
    sets: setJsons,
    thousandsMode,
  };
  const layout = resolveLayout(layoutInput);
  const expCols = ["Title", ...layout.columns];
  const node = tables.find((t) => t.name === sheet.title && t.data!.columns.join("|") === expCols.join("|"));
  if (!node) {
    v4bad.push(`${sheet.title}: no table with expected columns [${expCols.join(", ")}]`);
    continue;
  }
  const data = node.data!;
  const expectedHlxCols = 1 + layout.columns.length;
  check(
    `P3 dims ${sheet.title}`,
    data.columns.length === expectedHlxCols && data.rows.length === content.numberOfRows,
    `${data.columns.length}x${data.rows.length} vs layout ${expectedHlxCols}x${content.numberOfRows}`,
  );
  const expRows = expectedRows(layoutInput, layout, csv);
  for (let r = 0; r < data.rows.length; r++) {
    const expected = expRows[r];
    for (let c = 0; c < expected.length; c++) {
      v4cells++;
      if (data.rows[r][c] !== expected[c]) {
        v4bad.push(
          `${sheet.title} r${r} c${c} (${data.columns[c]}): got ${JSON.stringify(data.rows[r][c])}, want ${JSON.stringify(expected[c])}`,
        );
      }
    }
  }
  if (sheet.table.format === "grouped") {
    const presentCounts = setJsons
      .map((s, i) => (s === null ? null : layout.counts[i]))
      .filter((c): c is number => c !== null);
    const expectedReplicates = sheet.table.replicatesCount ?? Math.max(...presentCounts);
    const ok = data.groups === layout.presentSets.length && data.replicates === expectedReplicates;
    check(`P3 grouped ${sheet.title}`, ok === true, `groups=${data.groups} replicates=${data.replicates}`);
  }
}
check(
  "P4 cells",
  v4bad.length === 0,
  `${v4cells} cells compared; ${v4bad.length} mismatches${v4bad.length ? ": " + v4bad.slice(0, 3).join(" | ") : ""}`,
);

// P5 (C-01): analysis nodes — 2 nonlinear-regression (4PL, one per dataset)
// + 1 survival. The survival node must carry the CURRENT registry key
// "survival" (not the pre-rebase "survival-log-rank", which parseProjectFile
// flags as an unknown test) with log-rank params, and its parent table must
// be a Helix "survival" table.
const analyses = Object.values(project.nodes).filter((n) => n.type === "analysis");
const nonlin = analyses.filter((a) => a.analysisType === "nonlinear-regression");
const survival = analyses.filter((a) => a.analysisType === "survival");
const staleSurvival = analyses.filter((a) => (a.analysisType as string) === "survival-log-rank");
const nonlinOk =
  nonlin.length === 2 &&
  nonlin.every((a) => (a.analysisParams as { model?: string })?.model === "sigmoidal-4pl-x") &&
  new Set(nonlin.map((a) => (a.analysisParams as { y?: string })?.y)).size === 2 &&
  nonlin.every((a) => project.nodes[a.parentId ?? ""]?.name === "XY: Entering replicate data");
const survParams = survival[0]?.analysisParams as { curveTest?: string; correction?: string } | undefined;
const survOk =
  survival.length === 1 &&
  staleSurvival.length === 0 &&
  project.nodes[survival[0].parentId ?? ""]?.name === "Survival: Two groups" &&
  project.nodes[survival[0].parentId ?? ""]?.tableType === "survival" &&
  survParams?.curveTest === "logrank" &&
  survParams?.correction === "holm";
check(
  "P5 analyses",
  analyses.length === 3 && nonlinOk && survOk,
  `${analyses.length} nodes: ${analyses.map((a) => `${a.name} (${a.analysisType})`).join("; ")}`,
);

// P6: round-trip through Helix's own parser — with ZERO error issues. This is
// the regression test that would have caught the stale "survival-log-rank"
// key: parseProjectFile flags an unknown analysis type as an error.
const dir = await mkdtemp(join(tmpdir(), "prism-import-"));
const outPath = join(dir, "demo.hlx");
await writeFile(outPath, serializeProjectFile(project));
const parsed = parseProjectFile(JSON.parse(await readFile(outPath, "utf8")));
if ("error" in parsed) {
  check("P6 round-trip", false, parsed.error);
} else {
  const n = Object.keys(parsed.project.nodes).length;
  const errors = parsed.issues.filter((i) => i.severity === "error");
  check(
    "P6 round-trip",
    n === Object.keys(project.nodes).length && errors.length === 0,
    `${n} nodes re-read; issues: ${parsed.issues.map((i) => i.message).join(" | ") || "none"}`,
  );
}

// P7 (C-08): source untouched.
const afterHash = createHash("sha256")
  .update(await readFile(DEMO))
  .digest("hex");
check("P7 source untouched", beforeHash === afterHash, `sha256 ${beforeHash.slice(0, 12)}… before and after`);

// P8 (C-01 + C-10): report counts and honest wording.
const reportText = formatReport(report);
check(
  "P8 report",
  report.tables.length === 14 &&
    report.graphsNotTransferred === 17 &&
    report.layoutsNotTransferred === 1 &&
    report.orphanSheetsIgnored === 7 &&
    report.unreferencedTablesIgnored === 8 &&
    report.analysesUnsupported.length === 0 &&
    report.infoSheets === 1 &&
    report.infoSheetNames.join(", ") === "Project info 1" &&
    reportText.includes("Info sheets transferred: 1 — Project info 1.") &&
    reportText.includes("not transferred") &&
    !reportText.includes("100% compatible"),
  `tables=${report.tables.length} graphs=${report.graphsNotTransferred} layouts=${report.layoutsNotTransferred} orphans=${report.orphanSheetsIgnored} unreferenced=${report.unreferencedTablesIgnored} unsupported=${report.analysesUnsupported.length} info=${report.infoSheets}`,
);

// P10: the demo file's info sheet transfers — name, constants (string
// values, as Prism stores them) and notes — as an info node at the project
// root, after the tables. The trailing empty-named constant Prism writes is
// the new-row placeholder, not a constant.
{
  const infos = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "info");
  const sheet = infos[0]?.info;
  const byName = new Map((sheet?.constants ?? []).map((c) => [c.name, c.value]));
  check(
    "P10 info sheet",
    infos.length === 1 &&
      infos[0].name === "Project info 1" &&
      project.rootOrder.indexOf(infos[0].id) === 14 &&
      byName.get("Experiment Date") === "Dec-01-2024" &&
      byName.size === 6 &&
      sheet?.notes === "" &&
      sheet?.linkedTableId === null,
    `${infos.length} info sheet(s); constants: ${(sheet?.constants ?? []).map((c) => `${c.name}=${JSON.stringify(c.value)}`).join(", ")}`,
  );
}

// P9 (C-11): corrupt files fail with a plain-language error, never a crash.
async function expectRefusal(name: string, bytes: Uint8Array, want: string) {
  try {
    await convertPrism(bytes, name);
    check(`P9 corrupt ${name}`, false, "converted without error");
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    check(
      `P9 corrupt ${name}`,
      message.length > 0 && message.includes(want) && !message.includes("\n    at ") && !message.includes("node:"),
      message.slice(0, 120),
    );
  }
}
await expectRefusal(
  "truncated.prism",
  new Uint8Array(input.slice(0, Math.floor(input.length / 2))),
  "isn't a Prism 10",
);
await expectRefusal("not-a-prism.prism", new TextEncoder().encode("this is not a zip file at all"), "isn't a Prism 10");
{
  const empty = new JSZip();
  await expectRefusal(
    "no-document.prism",
    new Uint8Array(await empty.generateAsync({ type: "uint8array" })),
    "document.json is missing",
  );
}

// P14: corpus sweep (only when PRISM_TEST_CORPUS_PRISM10 is set and exists).
// Seq 700: like parity.ts g.5 (B-36), an unset corpus env must not skip
// green — it fails loudly unless the caller takes the explicit labelled
// skip (TITER_ALLOW_MISSING_CORPUS=1, which release.yml sets on the jobs
// that run npm test; gate machines with the corpus set
// PRISM_TEST_CORPUS_PRISM10 instead).
const corpusDir = process.env.PRISM_TEST_CORPUS_PRISM10;
if (corpusDir) {
  const files = (await readdir(corpusDir)).filter((f) => f.endsWith(".prism")).sort();
  // Files that must fail conversion (mirrors the converter CLI's
  // EXPECTED_REJECTS in verify-corpus.ts — same extension, not GraphPad at
  // all, or no data tables Helix can use).
  const knownRejects = new Set([
    "empty.prism",
    "synthetic-graphs-only.prism",
    "cloud-verification-mdp-zenodo-17746477.prism",
    "energy-system-zenodo-23184357.prism",
  ]);
  if (files.length === 0) {
    // Env set but empty is a misconfigured gate, not a skip.
    console.log(`✗ P14 corpus sweep DID NOT RUN — no .prism files in PRISM_TEST_CORPUS_PRISM10 (${corpusDir}).`);
    check("P14 corpus sweep", false, `no .prism files found in ${corpusDir} — corpus sweep did not run`);
  } else {
    let swept = 0;
    let sweptBad: string[] = [];
    for (const file of files) {
      const bytes = await readFile(join(corpusDir, file));
      try {
        const converted = await convertPrism(new Uint8Array(bytes), file);
        const reparsed = parseProjectFile(JSON.parse(serializeProjectFile(converted.project)));
        if ("error" in reparsed) sweptBad.push(`${file}: re-parse error ${reparsed.error}`);
        else if (reparsed.issues.some((i) => i.severity === "error")) {
          sweptBad.push(
            `${file}: ${reparsed.issues
              .filter((i) => i.severity === "error")
              .map((i) => i.message)
              .join("; ")}`,
          );
        } else if (knownRejects.has(file)) sweptBad.push(`${file}: converted, expected refusal`);
        else swept++;
      } catch (err) {
        if (knownRejects.has(file)) swept++;
        else sweptBad.push(`${file}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    check(
      "P14 corpus sweep",
      sweptBad.length === 0,
      `${swept}/${files.length} files converted + re-parsed clean${sweptBad.length ? ": " + sweptBad.slice(0, 3).join(" | ") : ""}`,
    );
  }
} else if (process.env.TITER_ALLOW_MISSING_CORPUS === "1") {
  // Explicit, labelled skip only: counted as skipped in the summary.
  skip(
    "P14 corpus sweep DID NOT RUN (explicit TITER_ALLOW_MISSING_CORPUS=1)",
    "PRISM_TEST_CORPUS_PRISM10 not set — sweep did not run by explicit opt-in; set it to the public corpus dir to run the sweep",
  );
} else {
  console.log(
    "✗ P14 corpus sweep DID NOT RUN — PRISM_TEST_CORPUS_PRISM10 not set (seq 700). " +
      "Set it to the public corpus dir, or set TITER_ALLOW_MISSING_CORPUS=1 for an explicit labelled skip.",
  );
  check(
    "P14 corpus sweep",
    false,
    "PRISM_TEST_CORPUS_PRISM10 not set — corpus sweep did not run; only demo-file checks were exercised",
  );
}

// P15 (BUG-10): excluded (struck-through) cells in a real Prism file —
// `cellAttributes` entries with "EXCLUDED" in the dataset JSON — restore
// as Titer excluded cells. Synthetic fixture, built here: an xy table
// whose A dataset is y_replicates with two ranges (range "0" excludes
// row 1, range "1" does not), whose B dataset is y_single excluding rows
// 0 and 2~3 (plus one malformed entry, which warns and leaves the cell
// live), and whose X dataset excludes row 2.
{
  const z = new JSZip();
  const sheetUid = "11111111-1111-1111-1111-111111111111";
  const tableUid = "22222222-2222-2222-2222-222222222222";
  const xUid = "33333333-3333-3333-3333-333333333333";
  const aUid = "44444444-4444-4444-4444-444444444444";
  const bUid = "55555555-5555-5555-5555-555555555555";
  const rtUid = "66666666-6666-6666-6666-666666666666";
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { graphs: [], layouts: [], analyses: [], info: [], data: [sheetUid] },
      sheetAttributesMap: { [sheetUid]: { title: "Data 1" } },
    }),
  );
  z.file(
    `data/sheets/${sheetUid}/sheet.json`,
    JSON.stringify({
      "@class": "DataSheet",
      title: "Data 1",
      table: {
        uid: tableUid,
        format: "xy",
        dataFormat: "y_replicates",
        dataSets: [aUid, bUid],
        xDataSet: xUid,
        rowTitlesDataSet: rtUid,
      },
    }),
  );
  z.file(`data/tables/${tableUid}/content.json`, JSON.stringify({ numberOfColumns: 5, numberOfRows: 4, version: 1 }));
  z.file(`data/tables/${tableUid}/data.csv`, "R1,1,10,20,100\nR2,2,11,21,101\nR3,3,12,22,102\nR4,4,13,23,103\n");
  const rep = (cellAttributes?: unknown[]) => ({
    "@class": "DriverReplicate",
    valueType: "real",
    commonAttributes: ["NUMERIC"],
    decimalsLength: 1,
    significantDigitsCount: 7,
    lastRow: 3,
    firstRow: 0,
    ...(cellAttributes ? { cellAttributes } : {}),
  });
  z.file(
    `data/sets/${xUid}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: xUid,
      format: "y_single",
      title: "X",
      attributes: ["DS_ATTR_X"],
      replicates: [rep([{ rows: "2", attributes: ["EXCLUDED"] }])],
    }),
  );
  z.file(
    `data/sets/${aUid}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: aUid,
      format: "y_replicates",
      title: "A",
      attributes: ["DS_ATTR_Y"],
      "replicate ranges": [
        { range: "0", replicate: rep([{ rows: "1", attributes: ["EXCLUDED"] }]) },
        { range: "1", replicate: rep() },
      ],
    }),
  );
  z.file(
    `data/sets/${bUid}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: bUid,
      format: "y_single",
      title: "B",
      attributes: ["DS_ATTR_Y"],
      replicates: [
        rep([
          { rows: "0", attributes: ["EXCLUDED"] },
          { rows: "2~3", attributes: ["EXCLUDED"] },
          { rows: "bogus", attributes: ["EXCLUDED"] },
        ]),
      ],
    }),
  );
  z.file(
    `data/sets/${rtUid}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: rtUid,
      format: "text",
      title: "Row titles",
      attributes: ["DS_ATTR_RT"],
      replicates: [],
    }),
  );
  const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array" }));
  const { project, report } = await convertPrism(bytes, "excluded-synthetic.prism");
  const table = project.rootOrder
    .map((id) => project.nodes[id])
    .find((n) => n?.type === "table" && n.name === "Data 1");
  // Full-grid cols: Title 0, X 1, A_1 2, A_2 3, B 4.
  const want = ["0,4", "1,2", "2,1", "2,4", "3,4"];
  check(
    "P15 excluded cells restored",
    JSON.stringify(table?.data?.excluded ?? []) === JSON.stringify(want),
    `excluded ${JSON.stringify(table?.data?.excluded ?? [])} (want ${JSON.stringify(want)})`,
  );
  check(
    "P15 malformed exclusion warns, cell stays live",
    report.issues.some((i) => i.message.includes("bogus")) && (table?.data?.rows?.[0]?.[4] ?? null) === "100",
    report.issues.map((i) => i.message).join(" | ") || "no issues",
  );
}

// P16 (BUG-10): real corpus files with EXCLUDED markers restore them —
// counts from an independent Python scan of the dataset JSONs (rows ×
// subcolumns per replicate range). Only when the corpus dir is set.
if (corpusDir) {
  const files = (await readdir(corpusDir)).filter((f) => f.endsWith(".prism"));
  const pins: [string, string, number][] = [
    ["sirna-pai-1-manuscript-data-zenodo-21038547.prism", "Cytokine data endpoint", 1],
    ["capsanoicids-241121-pn-zenodo-14204350.prism", "extracts peak relative", 29],
  ];
  for (const [file, tableName, want] of pins) {
    if (!files.includes(file)) continue;
    const { project } = await convertPrism(new Uint8Array(await readFile(join(corpusDir, file))), file);
    const table = project.rootOrder
      .map((id) => project.nodes[id])
      .find((n) => n?.type === "table" && n.name === tableName);
    const got = table?.data?.excluded?.length ?? 0;
    check(`P16 excluded cells in ${file} / ${tableName}`, got === want, `${got} excluded (want ${want})`);
  }
}

// P17 (seq 305): a Prism nested table imports as Column with the values
// intact, and the import report tells the user exactly what to do —
// convert it back with Table ▸ Convert Imported Nested Table… (seq 305's
// re-nest: each "Group_1" subcolumn regroups into its group), or with the
// titer_convert_nested_import tool. Generated fixture (same shape as P15),
// never a real Prism file: format "nested", y_replicates, two datasets
// of three replicates each.
{
  const z = new JSZip();
  const sheetUid = "77777777-7777-7777-7777-777777777777";
  const tableUid = "88888888-8888-8888-8888-888888888888";
  const aUid = "99999999-9999-9999-9999-999999999999";
  const bUid = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { graphs: [], layouts: [], analyses: [], info: [], data: [sheetUid] },
      sheetAttributesMap: { [sheetUid]: { title: "Nested data" } },
    }),
  );
  z.file(
    `data/sheets/${sheetUid}/sheet.json`,
    JSON.stringify({
      "@class": "DataSheet",
      title: "Nested data",
      table: {
        uid: tableUid,
        format: "nested",
        dataFormat: "y_replicates",
        replicatesCount: 3,
        dataSets: [aUid, bUid],
      },
    }),
  );
  z.file(`data/tables/${tableUid}/content.json`, JSON.stringify({ numberOfColumns: 6, numberOfRows: 3, version: 1 }));
  z.file(`data/tables/${tableUid}/data.csv`, "10,11,12,20,21,22\n30,31,32,40,41,42\n50,51,52,60,61,62\n");
  const rep = () => ({
    "@class": "DriverReplicate",
    valueType: "real",
    commonAttributes: ["NUMERIC"],
    decimalsLength: 1,
    significantDigitsCount: 7,
    lastRow: 2,
    firstRow: 0,
  });
  for (const [uid, title] of [
    [aUid, "Group A"],
    [bUid, "Group B"],
  ] as const) {
    z.file(
      `data/sets/${uid}.json`,
      JSON.stringify({
        "@class": "DataSet",
        uid,
        format: "y_replicates",
        title,
        attributes: ["DS_ATTR_Y"],
        replicates: [rep(), rep(), rep()],
      }),
    );
  }
  const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array" }));
  const { project, report } = await convertPrism(bytes, "nested-synthetic.prism");
  const table = project.rootOrder
    .map((id) => project.nodes[id])
    .find((n) => n?.type === "table" && n.name === "Nested data");
  const wantMessage =
    "“Nested data”: Prism nested tables import as Column — convert it back with Table ▸ Convert Imported Nested Table… (each “Group_1” subcolumn regroups into its group), or with the titer_convert_nested_import tool.";
  check(
    "P17 nested imports as Column, values intact",
    table?.tableType === "column" &&
      JSON.stringify(table?.data?.columns ?? []) ===
        JSON.stringify(["Title", "Group A_1", "Group A_2", "Group A_3", "Group B_1", "Group B_2", "Group B_3"]) &&
      JSON.stringify(table?.data?.rows ?? []) ===
        JSON.stringify([
          [null, "10", "11", "12", "20", "21", "22"],
          [null, "30", "31", "32", "40", "41", "42"],
          [null, "50", "51", "52", "60", "61", "62"],
        ]),
    `type=${table?.tableType} cols=${(table?.data?.columns ?? []).join(",")}`,
  );
  check(
    "P17 nested message names the import convert",
    report.issues.some((i) => i.severity === "warning" && i.message === wantMessage) &&
      formatReport(report).includes(wantMessage),
    report.issues.map((i) => i.message).join(" | ") || "no issues",
  );
}


// Seq 704/705/706: group-comparison, profile-CI and linear-regression
// options import from Prism's own seq701 fixture files (synthetic inputs,
// Prism 11.2.0; qa/prism-11/seq701). Each analysis node must land with the
// Titer type + params that recompute Prism's result, not "mapping
// unavailable".
{
  const fixture = async (name: string) =>
    convertPrism(new Uint8Array(await readFile(join(HERE, "..", "qa", "prism-11", "seq701", name))), name);
  const analysesOf = (r: ConvertResult) =>
    Object.values(r.project.nodes).filter((n) => n.type === "analysis");

  const unpaired = await fixture("seq701-ttest-unpaired.prism");
  const ua = analysesOf(unpaired);
  check(
    "seq704 unpaired t / Welch / Mann-Whitney import",
    ua.length === 3 &&
      ua.every((n) => n.analysisType === "compare-two-groups") &&
      ua.some((n) => JSON.stringify(n.analysisParams).includes('"equalVariance":true')) &&
      ua.some((n) => JSON.stringify(n.analysisParams).includes('"equalVariance":false')) &&
      ua.some((n) => JSON.stringify(n.analysisParams).includes('"gaussian":false')) &&
      ua.every((n) => JSON.stringify(n.analysisParams).includes('"Control"')),
    ua.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | "),
  );

  const paired = await fixture("seq701-ttest-paired.prism");
  const pa = analysesOf(paired);
  check(
    "seq704 paired t / Wilcoxon import",
    pa.length === 2 && pa.every((n) => n.analysisType === "compare-two-groups" &&
      JSON.stringify(n.analysisParams).includes('"paired":true')),
    pa.map((n) => `${n.name}:${JSON.stringify(n.analysisParams)}`).join(" | "),
  );

  const one = await fixture("seq701-ttest-onesample.prism");
  const oa = analysesOf(one);
  check(
    "seq704 one-sample t / Wilcoxon import vs hypothetical 10",
    oa.length === 2 && oa.every((n) => n.analysisType === "one-sample-t" &&
      JSON.stringify(n.analysisParams).includes('"hypotheticalValue":10')),
    oa.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | "),
  );

  const anova = await fixture("seq701-anova-oneway.prism");
  const aa = analysesOf(anova);
  check(
    "seq704 one-way ANOVA / Brown-Forsythe-Welch / Kruskal-Wallis import with posthocs",
    aa.length === 3 &&
      aa.some((n) => n.analysisType === "anova" && JSON.stringify(n.analysisParams).includes('"posthoc":"tukey"')) &&
      aa.some((n) => n.analysisType === "anova" && JSON.stringify(n.analysisParams).includes('"equalSd":false') &&
        JSON.stringify(n.analysisParams).includes('"posthoc":"t3"')) &&
      aa.some((n) => n.analysisType === "kruskal-wallis" && JSON.stringify(n.analysisParams).includes('"posthoc":"dunn"')),
    aa.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | "),
  );

  const twoway = await fixture("seq701-anova-twoway.prism");
  const ta = analysesOf(twoway);
  const twowayTable = ta.length ? twoway.project.nodes[ta[0].parentId ?? ""] : undefined;
  await startR(fileURLToPath(new URL("../node_modules/webr/dist/", import.meta.url)));
  const twowayRun =
    ta.length && twowayTable?.data
      ? await runAnalysis("two-way-anova", twowayTable.data, ta[0].analysisParams as never)
      : undefined;
  const low = twowayRun && !("error" in twowayRun) ? twowayRun.comparisons?.[0] : undefined;
  check(
    "seq704 two-way ANOVA imports single-family Sidak at Prism adjP 0.0095",
    ta.length === 1 &&
      ta[0].analysisType === "two-way-anova" &&
      JSON.stringify(ta[0].analysisParams).includes('"posthocFamily":"single"') &&
      low != null &&
      Math.abs((low.p ?? NaN) - 0.0095) < 5e-5 &&
      Math.abs((low.low ?? NaN) - -5.262) < 5e-4 &&
      Math.abs((low.high ?? NaN) - -0.7381) < 5e-4,
    `${ta.map((n) => `${n.name}:${n.analysisType}:${JSON.stringify(n.analysisParams)}`).join(" | ")} Low=${JSON.stringify(low)}`,
  );

  // Synthetic importer pins: FDR method/Q, selected pairs, significance
  // level, and duplicate titles are transferred or named, never dropped
  // silently into wrong statistics.
  const groupedSpec = {
    tables: [{
      sheetTitle: "Grouped", format: "grouped", dataFormat: "y_replicates", replicatesCount: 3,
      sets: [
        { uid: "C0000001", title: "Control", replicates: [1, 1, 1] },
        { uid: "C0000002", title: "Treated", replicates: [1, 1, 1] },
      ],
      csv: [["9", "10", "11", "12", "13", "14"], ["14", "15", "16", "19", "20", "21"], ["17", "18", "19", "26", "27", "28"]],
    }],
  };
  const fdrImport = await convertPrism(new Uint8Array(await buildPrism({
    ...groupedSpec,
    analyses: [{
      title: "Two-way FDR", analysisClass: "TWO_WAY_ANOVA",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
      params: { content: {
        experimentalDesign: "ORDINARY_ANOVA",
        postTests: { type: "PAIRWISE_TESTS", pairwiseTests: {
          meansDesignType: "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY",
          pairwiseDesign: { type: "ALL_VS_ALL" },
          multipleComparisons: { type: "FDR", fdr: { test: "BENJAMINI_KRIEGER_YEKUTIELI", options: { discoveryLevel: 0.1 } } },
        } },
      } },
    }],
  })), "fdr.prism");
  const fdrParams = JSON.stringify(analysesOf(fdrImport)[0]?.analysisParams ?? {});
  check(
    "seq704 two-way FDR import carries method, Q and single family",
    fdrParams.includes('"posthoc":"fdr"') && fdrParams.includes('"fdrMethod":"bky"') &&
      fdrParams.includes('"fdrQ":10') && fdrParams.includes('"posthocFamily":"single"'),
    fdrParams,
  );
  const selectedImport = await convertPrism(new Uint8Array(await buildPrism({
    ...groupedSpec,
    analyses: [{
      title: "Two-way selected", analysisClass: "TWO_WAY_ANOVA",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
      params: { content: {
        experimentalDesign: "ORDINARY_ANOVA",
        postTests: { type: "PAIRWISE_TESTS", pairwiseTests: {
          meansDesignType: "COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY",
          pairwiseDesign: { type: "SELECTED_PAIRS", selectedPairIDList: [
            { first: { col: { uid: "C0000001" } }, second: { col: { uid: "C0000002" } } },
          ] },
          multipleComparisons: { type: "STATISTICAL", statistical: {
            test: "BONFERRONI_SIDAK", options: { significanceLevel: 0.01 },
          } },
        } },
      } },
    }],
  })), "selected.prism");
  const selectedParams = JSON.stringify(analysesOf(selectedImport)[0]?.analysisParams ?? {});
  const selectedIssues = selectedImport.report.issues.map((i) => i.message).join(" | ");
  check(
    "seq704 two-way selected pairs and alpha warn and drop posthoc",
    selectedParams.includes('"posthoc":"none"') &&
      selectedIssues.includes("selected-pairs") && selectedIssues.includes("significance level 0.01"),
    `${selectedParams} issues=${selectedIssues}`,
  );
  const columnSpec = {
    tables: [{
      sheetTitle: "Columns", format: "column", dataFormat: "y_replicates",
      sets: [
        { uid: "C0000001", title: "A", replicates: [1] },
        { uid: "C0000002", title: "B", replicates: [1] },
        { uid: "C0000003", title: "C", replicates: [1] },
      ],
      csv: [["1", "4", "7"], ["2", "5", "8"], ["3", "6", "9"]],
    }],
  };
  const oneWayFdr = await convertPrism(new Uint8Array(await buildPrism({
    ...columnSpec,
    analyses: [{
      title: "One-way FDR", analysisClass: "ONE_WAY_ANOVA",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }, { uid: "C0000003" }],
      params: { content: {
        experimentalDesign: "ORDINARY_ANOVA",
        postTests: { type: "PAIRWISE_TESTS", pairwiseTests: {
          pairwiseDesign: { type: "ALL_VS_ALL" },
          multipleComparisons: { type: "FDR", fdr: { test: "BENJAMINI_KRIEGER_YEKUTIELI", options: { discoveryLevel: 0.05 } } },
        } },
      } },
    }],
  })), "oneway-fdr.prism");
  const oneWayParams = JSON.stringify(analysesOf(oneWayFdr)[0]?.analysisParams ?? {});
  check(
    "seq704 one-way BKY FDR warns and drops posthoc (BH-only runner)",
    oneWayParams.includes('"posthoc":"none"') &&
      oneWayFdr.report.issues.some((i) => i.message.includes("FDR approach (BKY")),
    `${oneWayParams} issues=${oneWayFdr.report.issues.map((i) => i.message).join(" | ")}`,
  );
  // Sweep 127: Kruskal–Wallis Dunn on selected pairs / vs a control has
  // no compared/control param to land in — it must warn and import
  // without comparisons, never Dunn on every pair.
  const kruskalDesign = async (pairwiseDesign: Record<string, unknown>) =>
    convertPrism(new Uint8Array(await buildPrism({
      ...columnSpec,
      analyses: [{
        title: "Kruskal Dunn design", analysisClass: "ONE_WAY_ANOVA",
        inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }, { uid: "C0000003" }],
        params: { content: {
          experimentalDesign: "KRUSKAL_WALLIS_TEST",
          postTests: { type: "PAIRWISE_TESTS", pairwiseTests: {
            pairwiseDesign,
            multipleComparisons: { type: "STATISTICAL", statistical: { test: "DUNN" } },
          } },
        } },
      }],
    })), "kruskal-design.prism");
  const kruskalSelected = await kruskalDesign({
    type: "SELECTED_PAIRS",
    selectedPairIDList: [{ first: { col: { uid: "C0000001" } }, second: { col: { uid: "C0000002" } } }],
  });
  const kruskalControl = await kruskalDesign({
    type: "ALL_VS_CONTROL",
    controlID: { col: { uid: "C0000001" } },
  });
  const kruskalParamsOf = (r: typeof kruskalSelected) =>
    JSON.stringify(analysesOf(r)[0]?.analysisParams ?? {});
  check(
    "sweep127 Kruskal Dunn selected-pairs/vs-control warns and drops posthoc (never every pair)",
    analysesOf(kruskalSelected)[0]?.analysisType === "kruskal-wallis" &&
      kruskalParamsOf(kruskalSelected).includes('"posthoc":"none"') &&
      kruskalSelected.report.issues.some((i) => i.message.includes("selected-pairs")) &&
      analysesOf(kruskalControl)[0]?.analysisType === "kruskal-wallis" &&
      kruskalParamsOf(kruskalControl).includes('"posthoc":"none"') &&
      kruskalControl.report.issues.some((i) => i.message.includes("against a control")),
    `selected=${kruskalParamsOf(kruskalSelected)} issues=${kruskalSelected.report.issues.map((i) => i.message).join(" | ")} ` +
      `control=${kruskalParamsOf(kruskalControl)} issues=${kruskalControl.report.issues.map((i) => i.message).join(" | ")}`,
  );
  const dupImport = await convertPrism(new Uint8Array(await buildPrism({
    tables: [{
      sheetTitle: "Duplicates", format: "column", dataFormat: "y_replicates",
      sets: [
        { uid: "C0000001", title: "Response", replicates: [1] },
        { uid: "C0000002", title: "Response", replicates: [1] },
        { uid: "C0000003", title: "Other", replicates: [1] },
      ],
      csv: [["100", "1", "4"], ["100", "2", "5"], ["100", "3", "6"]],
    }],
    analyses: [{
      title: "Duplicate t", analysisClass: "T_TESTS_AND_NONPARAMETRIC",
      inputDataSets: [{ uid: "C0000002" }, { uid: "C0000003" }],
      params: { content: { experimentalDesign: "UNPAIRED_T_TEST" } },
    }],
  })), "duplicate.prism");
  check(
    "seq704 duplicate-title input resolves unsupported, not the wrong dataset",
    analysesOf(dupImport).length === 0 &&
      dupImport.report.analysesUnsupported.some((m) => m.includes("shares the title")),
    dupImport.report.analysesUnsupported.join("; "),
  );

  // Seq963d (Dec 26 specimens): multiple-t / CHI2 GOF / simple logistic /
  // PCA captured shapes import; an uncaptured variant stays named.
  const mtImport = await convertPrism(new Uint8Array(await buildPrism({
    ...groupedSpec,
    analyses: [{
      title: "Multiple t", analysisClass: "MULTIPLE_TWO_SAMPLE_TESTS",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
      params: { content: {
        test: "MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS",
        multipleComparisons: { type: "FDR", fdr: { test: "BENJAMINI_KRIEGER_YEKUTIELI", options: { discoveryLevel: 1 } } },
      } },
    }],
  })), "multiple-t.prism");
  const mtParams = JSON.stringify(analysesOf(mtImport)[0]?.analysisParams ?? {});
  check(
    "seq963d grouped multiple-t imports as multiple-t-tests (BKY FDR Q=1)",
    analysesOf(mtImport)[0]?.analysisType === "multiple-t-tests" &&
      mtParams.includes('"correction":"fdr-bky"') && mtParams.includes('"q":1') &&
      mtParams.includes('"pooledSd":true'),
    mtParams,
  );
  const gofImport = await convertPrism(new Uint8Array(await buildPrism({
    tables: [{
      sheetTitle: "Parts whole", format: "parts-of-whole", dataFormat: "y_single",
      sets: [
        { uid: "C0000001", title: "Observed", replicates: [1] },
        { uid: "C0000002", title: "Expected", replicates: [1] },
      ],
      csv: [["42", "50"], ["58", "50"], ["35", "40"], ["45", "40"]],
    }],
    analyses: [{
      title: "O vs E", analysisClass: "CHI2",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }],
      params: { content: {
        data: { expectedValuesType: "COUNTS" },
        calc: { test: "CHI_SQUARE_TEST", outcomes: [
          { rowIdx: 1, expectedCount: 50 }, { rowIdx: 2, expectedCount: 50 },
          { rowIdx: 3, expectedCount: 40 }, { rowIdx: 4, expectedCount: 40 },
        ] },
      } },
    }],
  })), "gof.prism");
  const gofParams = JSON.stringify(analysesOf(gofImport)[0]?.analysisParams ?? {});
  check(
    "seq963d CHI2 goodness-of-fit imports with expected counts",
    analysesOf(gofImport)[0]?.analysisType === "chi-square-gof" &&
      gofParams.includes('"expectedMode":"counts"') &&
      gofParams.includes('"expectedValues":[50,50,40,40]'),
    gofParams + " unsupported=" + gofImport.report.analysesUnsupported.join(";"),
  );
  const slImport = await convertPrism(new Uint8Array(await buildPrism({
    tables: [{
      sheetTitle: "Dose binary", format: "xy", dataFormat: "y_single",
      x: { uid: "C0000009", title: "Dose" },
      sets: [{ uid: "C0000001", title: "Response", replicates: [1] }],
      csv: [["0", "0"], ["1", "0"], ["2", "1"], ["3", "1"]],
    }],
    analyses: [{
      title: "Simple logistic", analysisClass: "SIMPLE_LOGISTIC_REGRESSION",
      inputDataSets: [{ uid: "C0000001" }],
      params: { content: { options: { confidenceLevel: 95 } } },
    }],
  })), "simple-logistic.prism");
  check(
    "seq963d XY simple logistic imports on the single Y",
    analysesOf(slImport)[0]?.analysisType === "simple-logistic-regression",
    JSON.stringify(analysesOf(slImport).map((n) => [n.analysisType, n.analysisParams])) +
      " unsupported=" + slImport.report.analysesUnsupported.join(";"),
  );
  const pcaImport = await convertPrism(new Uint8Array(await buildPrism({
    tables: [{
      sheetTitle: "MV", format: "multivariable", dataFormat: "y_single",
      sets: [
        { uid: "C0000001", title: "Dose", replicates: [1] },
        { uid: "C0000002", title: "Age", replicates: [1] },
        { uid: "C0000003", title: "Marker", replicates: [1] },
      ],
      csv: [["1", "20", "5"], ["2", "30", "7"], ["3", "40", "9"]],
    }],
    analyses: [{
      title: "PCA", analysisClass: "PCA",
      inputDataSets: [{ uid: "C0000001" }, { uid: "C0000002" }, { uid: "C0000003" }],
      params: { content: {
        data: { variables: [{ col: { title: "Dose" } }, { col: { title: "Age" } }, { col: { title: "Marker" } }] },
        calc: { transform: "STANDARDIZE_DATA", componentCount: 2 },
      } },
    }],
  })), "pca.prism");
  const pcaParams = JSON.stringify(analysesOf(pcaImport)[0]?.analysisParams ?? {});
  check(
    "seq963d PCA imports standardized variables as correlation PCA",
    analysesOf(pcaImport)[0]?.analysisType === "principal-component-analysis" &&
      pcaParams.includes('"scale":"correlation"') && pcaParams.includes('"components":2'),
    pcaParams + " unsupported=" + pcaImport.report.analysesUnsupported.join(";"),
  );

  const linear = await fixture("seq701-linear-interp-runs.prism");
  const la = analysesOf(linear);
  check(
    "seq706 linear regression imports interpolation + runs options",
    la.length === 1 && la[0].analysisType === "linear-regression" &&
      JSON.stringify(la[0].analysisParams).includes('"interpolateX":5.5') &&
      JSON.stringify(la[0].analysisParams).includes('"interpolateY":0') &&
      JSON.stringify(la[0].analysisParams).includes('"runsTest":true') &&
      !linear.report.issues.some((i) => i.message.includes("not transferred")),
    `${la.map((n) => JSON.stringify(n.analysisParams)).join(" | ")} issues=${linear.report.issues.map((i) => i.message).join(" | ")}`,
  );

  const profile = await fixture("seq701-profile-4pl-truncated.prism");
  const pra = analysesOf(profile);
  check(
    "seq705 nonlinear import carries the CI method (profile + Wald)",
    pra.length === 2 &&
      pra.some((n) => JSON.stringify(n.analysisParams).includes('"ciMethod":"profile"')) &&
      pra.some((n) => JSON.stringify(n.analysisParams).includes('"ciMethod":"wald"')),
    pra.map((n) => `${n.name}:${JSON.stringify(n.analysisParams)}`).join(" | "),
  );
}

// L3 (fuzz/prism-warning-accuracy): hand-built synthetic .prism edge cases —
// empty/graphs-only workbooks, duplicate + unicode sheet names, malformed
// document.json shapes, a huge declared row count, and a listed sheet whose
// files are missing. All must convert cleanly or refuse plainly — never
// hang, crash, or silently succeed with wrong data. Generated fixtures only.
{
  const docHead = {
    "@class": "Document",
    createdBy: { name: "Prism", version: "10.3.0" },
    formatVersion: "1-4-1",
  };
  async function zipOf(files: Record<string, string>): Promise<Uint8Array> {
    const z = new JSZip();
    for (const [p, c] of Object.entries(files)) z.file(p, c);
    return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
  }
  const rep = (lastRow: number) => ({
    "@class": "DriverReplicate",
    valueType: "real",
    commonAttributes: ["NUMERIC"],
    decimalsLength: 1,
    significantDigitsCount: 7,
    lastRow,
    firstRow: 0,
  });
  // One minimal Column table per entry: sheets[i] = {title, csv (one data column)}.
  async function columnPrism(sheets: { title: string; csv: string }[]): Promise<Uint8Array> {
    const z = new JSZip();
    const dataUids: string[] = [];
    const titles: Record<string, { title: string }> = {};
    sheets.forEach((s, i) => {
      const sheetUid = `c000000${i}-0000-4000-8000-00000000000${i}`;
      const tableUid = `d000000${i}-0000-4000-8000-00000000000${i}`;
      const setUid = `e000000${i}-0000-4000-8000-00000000000${i}`;
      dataUids.push(sheetUid);
      titles[sheetUid] = { title: s.title };
      const rowCount = s.csv.trim() === "" ? 0 : s.csv.trim().split("\n").length;
      z.file(
        `data/sheets/${sheetUid}/sheet.json`,
        JSON.stringify({
          "@class": "DataSheet",
          title: s.title,
          table: { uid: tableUid, format: "column", dataFormat: "y_single", dataSets: [setUid] },
        }),
      );
      z.file(
        `data/tables/${tableUid}/content.json`,
        JSON.stringify({ numberOfColumns: 1, numberOfRows: rowCount, version: 1 }),
      );
      z.file(`data/tables/${tableUid}/data.csv`, s.csv);
      z.file(
        `data/sets/${setUid}.json`,
        JSON.stringify({
          "@class": "DataSet",
          uid: setUid,
          format: "y_single",
          title: "A",
          attributes: ["DS_ATTR_Y"],
          replicates: [rep(Math.max(0, rowCount - 1))],
        }),
      );
    });
    z.file(
      "document.json",
      JSON.stringify({
        ...docHead,
        sheets: { graphs: [], layouts: [], analyses: [], info: [], data: dataUids },
        sheetAttributesMap: titles,
      }),
    );
    return new Uint8Array(await z.generateAsync({ type: "uint8array" }));
  }
  // L3P1: duplicate unicode sheet names — both tables import, cells distinct.
  {
    const bytes = await columnPrism([
      { title: "データ ☕ مرحبا", csv: "1\n" },
      { title: "データ ☕ مرحبا", csv: "2\n" },
    ]);
    const r = await convertPrism(bytes, "l3-dup.prism");
    const dupTables = r.project.rootOrder
      .map((id) => r.project.nodes[id])
      .filter((n) => n?.type === "table");
    check(
      "L3P1 duplicate unicode sheet names import both, cells distinct",
      dupTables.length === 2 &&
        dupTables.every((t) => t.name === "データ ☕ مرحبا") &&
        dupTables[0].data?.rows?.[0]?.[1] === "1" &&
        dupTables[1].data?.rows?.[0]?.[1] === "2",
      dupTables.map((t) => `${t.name}=${JSON.stringify(t.data?.rows)}`).join(" | "),
    );
  }
  // L3P2: empty workbook and graphs-only workbook refuse plainly (no silent
  // empty project, no hang).
  for (const [name, sheets] of [
    ["l3-empty.prism", { graphs: [], layouts: [], analyses: [], info: [], data: [] }],
    ["l3-graphsonly.prism", { graphs: ["GA", "GB"], layouts: ["LA"], analyses: [], info: [], data: [] }],
  ] as const) {
    let refused = "";
    try {
      await convertPrism(
        await zipOf({ "document.json": JSON.stringify({ ...docHead, sheets, sheetAttributesMap: {} }) }),
        name,
      );
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    check(
      `L3P2 ${name} refuses plainly`,
      refused.includes("has no data tables") && !refused.includes("\n    at ") && !refused.includes("node:"),
      refused.slice(0, 160) || "converted without error",
    );
  }
  // L3P3: malformed document.json shapes refuse with plain language. The
  // null case pins the wording fix ("holds null", not "holds object").
  for (const [label, docText, want] of [
    ["invalid JSON", "{", "isn't valid JSON"],
    ["null", "null", "holds null"],
    ["list", "[]", "a list"],
    ["number", "42", "holds number"],
  ] as const) {
    let refused = "";
    try {
      await convertPrism(await zipOf({ "document.json": docText }), "l3-bad.prism");
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    check(
      `L3P3 document.json ${label} refuses plainly`,
      refused.includes(want),
      refused.slice(0, 160) || "converted without error",
    );
  }
  // L3P4: huge declared row count clamps at the 50,000 ceiling with warnings
  // (bounded work — the suite completing at all is the no-hang evidence).
  {
    const sheetUid = "f0000000-0000-4000-8000-000000000000";
    const tableUid = "f0000001-0000-4000-8000-000000000001";
    const setUid = "f0000002-0000-4000-8000-000000000002";
    const z = new JSZip();
    z.file(
      "document.json",
      JSON.stringify({
        ...docHead,
        sheets: { graphs: [], layouts: [], analyses: [], info: [], data: [sheetUid] },
        sheetAttributesMap: { [sheetUid]: { title: "Huge" } },
      }),
    );
    z.file(
      `data/sheets/${sheetUid}/sheet.json`,
      JSON.stringify({
        "@class": "DataSheet",
        title: "Huge",
        table: { uid: tableUid, format: "column", dataFormat: "y_single", dataSets: [setUid] },
      }),
    );
    z.file(`data/tables/${tableUid}/content.json`, JSON.stringify({ numberOfColumns: 1, numberOfRows: 999999999, version: 1 }));
    z.file(`data/tables/${tableUid}/data.csv`, "1\n2\n");
    z.file(
      `data/sets/${setUid}.json`,
      JSON.stringify({
        "@class": "DataSet", uid: setUid, format: "y_single", title: "A",
        attributes: ["DS_ATTR_Y"], replicates: [rep(1)],
      }),
    );
    const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array" }));
    const r = await convertPrism(bytes, "l3-huge.prism");
    const huge = Object.values(r.project.nodes).find((n) => n.type === "table");
    check(
      "L3P4 huge numberOfRows clamps to 50,000 with warnings, no hang",
      huge?.data?.rows.length === 50000 &&
        // Low#89: prism.ts formats the ceiling with toLocaleString(), so the
        // expectation must use the same locale formatting (50.000 under de_DE).
        r.report.issues.some((i) => i.message.includes(`${(50000).toLocaleString()} import ceiling`)),
      `rows=${huge?.data?.rows.length}; issues: ${r.report.issues.map((i) => i.message).join(" | ")}`,
    );
  }
  // L3P5: listed data sheet with no sheet.json at all — the table is left
  // out and, with nothing usable left, the import refuses plainly.
  {
    const bytes = await zipOf({
      "document.json": JSON.stringify({
        ...docHead,
        sheets: { graphs: [], layouts: [], analyses: [], info: [], data: ["deadbeef-0000-4000-8000-000000000000"] },
        sheetAttributesMap: { "deadbeef-0000-4000-8000-000000000000": { title: "Ghost" } },
      }),
    });
    let refused = "";
    try {
      await convertPrism(bytes, "l3-ghost.prism");
    } catch (err) {
      refused = err instanceof Error ? err.message : String(err);
    }
    check(
      "L3P5 missing sheet files refuse plainly (no silent empty project)",
      refused.includes("has no data tables"),
      refused.slice(0, 160) || "converted without error",
    );
  }

}

// Seq963 specimens (qa/prism-11/seq963, real Prism 11.2 synthetic):
// descriptive / ROC / Spearman / Yates / trend / RM two-way import to
// the Titer analyses that recompute Prism's displayed values, with
// every non-transferred option named. On the base importer all six
// landed in analysesUnsupported ("mapping unavailable").
{
  const fixture963 = async (name: string) =>
    convertPrism(new Uint8Array(await readFile(join(HERE, "..", "qa", "prism-11", "seq963", name))), name);
  const analyses963 = (r: ConvertResult) => Object.values(r.project.nodes).filter((n) => n.type === "analysis");
  const run963 = async (r: ConvertResult) => {
    const a = analyses963(r)[0];
    const t = a ? r.project.nodes[a.parentId ?? ""] : undefined;
    return a && t?.data ? runAnalysis(a.analysisType as never, t.data, a.analysisParams as never) : undefined;
  };
  const stat963 = (r: Awaited<ReturnType<typeof run963>>, label: string) =>
    r && !("error" in r) ? r.stats.find((s) => s.label === label)?.value : undefined;

  const desc = await fixture963("seq963-descriptive-default.prism");
  const descRun = await run963(desc);
  const alpha = descRun && !("error" in descRun) ? descRun.groups.find((g) => g.name === "Alpha") : undefined;
  const beta = descRun && !("error" in descRun) ? descRun.groups.find((g) => g.name === "Beta") : undefined;
  check(
    "seq963 descriptive imports + recomputes Prism means/SD/SEM/min/max",
    analyses963(desc).length === 1 &&
      analyses963(desc)[0].analysisType === "descriptive-statistics" &&
      JSON.stringify((analyses963(desc)[0].analysisParams as any)?.sets) === JSON.stringify(["Alpha", "Beta"]) &&
      desc.report.analysesUnsupported.length === 0 &&
      Math.abs((alpha?.mean ?? NaN) - 5.1625) < 1e-9 &&
      Math.abs((alpha?.sd ?? NaN) - 0.2669) < 5e-5 &&
      Math.abs((alpha?.sem ?? NaN) - 0.09437) < 5e-6 &&
      alpha?.min === 4.8 && alpha?.max === 5.6 &&
      Math.abs((beta?.mean ?? NaN) - 12.342857142857) < 1e-9 && beta?.n === 7 &&
      Math.abs(((alpha as any)?.skewness ?? NaN) - 0.2957639404994861) < 1e-12 &&
      Math.abs(((alpha as any)?.kurtosis ?? NaN) - -0.6515235457063726) < 1e-12 &&
      desc.report.issues.some((i) => i.message.includes("full descriptive set")),
    `alpha=${JSON.stringify(alpha)} beta=${JSON.stringify(beta)} issues=${desc.report.issues.map((i) => i.message).join(" | ")}`,
  );

  const descAll = await fixture963("seq963-descriptive-all-options.prism");
  check(
    "seq963 descriptive all-options names harmonic/quadratic/percentile/CI losses",
    analyses963(descAll)[0]?.analysisType === "descriptive-statistics" &&
      descAll.report.analysesUnsupported.length === 0 &&
      descAll.report.issues.some(
        (i) =>
          i.message.includes("harmonic mean") && i.message.includes("quadratic mean") &&
          i.message.includes("90th percentile") && i.message.includes("CI of the median") &&
          i.message.includes("geometric SD factor"),
      ),
    descAll.report.issues.map((i) => i.message).join(" | "),
  );

  const roc = await fixture963("seq963-roc-default.prism");
  const rocRun = await run963(roc);
  const rocTable = Object.values(roc.project.nodes).find((n) => n.type === "table");
  check(
    "seq963 ROC re-joins Control/Patient to Truth/Score, AUC 0.9306",
    analyses963(roc)[0]?.analysisType === "roc-curve" &&
      (analyses963(roc)[0].analysisParams as any)?.positive === "Patient" &&
      JSON.stringify(rocTable?.data?.columns) === JSON.stringify(["Title", "Truth", "Score"]) &&
      rocTable?.data?.rows.length === 12 &&
      Math.abs((stat963(rocRun, "AUC") ?? NaN) - 0.9306) < 5e-5 &&
      roc.report.analysesUnsupported.length === 0 &&
      roc.report.issues.some((i) => i.message.includes("DeLong")),
    `params=${JSON.stringify(analyses963(roc)[0]?.analysisParams)} AUC=${stat963(rocRun, "AUC")} SE=${stat963(rocRun, "AUC standard error")}`,
  );

  const rocSwapped = await fixture963("seq963-roc-swapped-fraction.prism");
  const rocSwappedRun = await run963(rocSwapped);
  check(
    "seq963 ROC swapped roles orients like Prism (AUC still 0.9306, fraction named)",
    (analyses963(rocSwapped)[0]?.analysisParams as any)?.positive === "Patient" &&
      Math.abs((stat963(rocSwappedRun, "AUC") ?? NaN) - 0.9306) < 5e-5 &&
      rocSwapped.report.issues.some((i) => i.message.includes("orients the ROC curve")) &&
      rocSwapped.report.issues.some((i) => i.message.includes("fractions")),
    `params=${JSON.stringify(analyses963(rocSwapped)[0]?.analysisParams)} AUC=${stat963(rocSwappedRun, "AUC")}`,
  );

  const spear = await fixture963("seq963-correlation-spearman.prism");
  const spearRun = await run963(spear);
  const matrix = spearRun && !("error" in spearRun) ? (spearRun as any).matrix : undefined;
  check(
    "seq963 Spearman CONTROL_VS_ALL imports as matrix, r/P match Prism, extra pair named",
    analyses963(spear)[0]?.analysisType === "correlation-matrix" &&
      (analyses963(spear)[0].analysisParams as any)?.method === "spearman" &&
      Math.abs((matrix?.r?.[0]?.[1] ?? NaN) - 1) < 1e-12 &&
      Math.abs((matrix?.r?.[0]?.[2] ?? NaN) - -0.9286) < 5e-5 &&
      Math.abs((matrix?.p?.[0]?.[2] ?? NaN) - 0.0022) < 5e-5 &&
      spear.report.issues.some((i) => i.message.includes("also reports the 1 pair")),
    `params=${JSON.stringify(analyses963(spear)[0]?.analysisParams)} r=${JSON.stringify(matrix?.r)}`,
  );

  const yates = await fixture963("seq963-contingency-yates.prism");
  const yatesRun = await run963(yates);
  check(
    "seq963 Yates imports + recomputes chi2 3.610 P 0.0574",
    (analyses963(yates)[0]?.analysisParams as any)?.test === "yates" &&
      Math.abs((stat963(yatesRun, "Chi-square (Yates' correction)") ?? NaN) - 3.61) < 5e-4 &&
      Math.abs((stat963(yatesRun, "P value") ?? NaN) - 0.0574) < 5e-5,
    `params=${JSON.stringify(analyses963(yates)[0]?.analysisParams)} chi2=${stat963(yatesRun, "Chi-square (Yates' correction)")} p=${stat963(yatesRun, "P value")}`,
  );

  const trend = await fixture963("seq963-contingency-trend.prism");
  const trendRun = await run963(trend);
  check(
    "seq963 trend imports with ordering confirmation, chi2 15.02 P 0.0001",
    (analyses963(trend)[0]?.analysisParams as any)?.test === "trend" &&
      (analyses963(trend)[0]?.analysisParams as any)?.trendOrdered === true &&
      trend.report.analysesUnsupported.length === 0 &&
      Math.abs((stat963(trendRun, "Chi-square for trend") ?? NaN) - 15.02) < 5e-3 &&
      Math.abs((stat963(trendRun, "P value (test for trend)") ?? NaN) - 0.0001) < 5e-5,
    `${JSON.stringify(analyses963(trend)[0]?.analysisParams)} chi2=${stat963(trendRun, "Chi-square for trend")} p=${stat963(trendRun, "P value (test for trend)")}`,
  );

  const rm = await fixture963("seq963-twoway-rm-rows-matched.prism");
  const rmRun = await run963(rm);
  check(
    "seq963 RM two-way rows-matched imports repeated-measures GG, P values match Prism",
    analyses963(rm)[0]?.analysisType === "two-way-anova" &&
      (analyses963(rm)[0]?.analysisParams as any)?.design === "repeated-measures" &&
      (analyses963(rm)[0]?.analysisParams as any)?.sphericity === false &&
      (analyses963(rm)[0]?.analysisParams as any)?.posthoc === "none" &&
      rm.report.analysesUnsupported.length === 0 &&
      Math.abs((stat963(rmRun, "Group P value") ?? NaN) - 0.0007) < 5e-5 &&
      (stat963(rmRun, "Row P value") ?? NaN) < 0.0001 &&
      Math.abs((stat963(rmRun, "Interaction P value") ?? NaN) - 0.0102) < 5e-5 &&
      Math.abs((stat963(rmRun, "Geisser-Greenhouse epsilon") ?? NaN) - 0.5) < 1e-9,
    `${JSON.stringify(analyses963(rm)[0]?.analysisParams)} groupP=${stat963(rmRun, "Group P value")} rowP=${stat963(rmRun, "Row P value")} intP=${stat963(rmRun, "Interaction P value")}`,
  );

  const mixed = await fixture963("seq963-mixed-project.prism");
  check(
    "seq963 mixed project: 8 tables + descriptive, nothing unsupported",
    mixed.report.tables.length === 8 &&
      analyses963(mixed).length === 1 &&
      analyses963(mixed)[0].analysisType === "descriptive-statistics" &&
      mixed.report.analysesUnsupported.length === 0,
    `tables=${mixed.report.tables.join(",")} unsupported=${mixed.report.analysesUnsupported.join(";")}`,
  );
}

// Sweep 171 pins: malformed resultSheets ({} / [null]) on the ROC
// specimen import without crashing — the fitted-line and ROC
// result linkers guard like the Transform walk.
{
  const rocBytes = await readFile(join(HERE, "..", "qa", "prism-11", "seq963", "seq963-roc-default.prism"));
  for (const bad of [{}, [null]] as unknown[]) {
    const z171 = await JSZip.loadAsync(rocBytes);
    for (const path of Object.keys(z171.files).filter((f) => /^analyses\/[^/]+\/sheet\.json$/.test(f))) {
      const sheet = JSON.parse(await z171.file(path)!.async("string"));
      sheet.resultSheets = bad;
      z171.file(path, JSON.stringify(sheet));
    }
    const mutated171 = await convertPrism(
      await z171.generateAsync({ type: "uint8array" }),
      "s171-roc-result-sheets.prism",
    );
    check(
      `S171 malformed resultSheets ${JSON.stringify(bad)} ROC import ok`,
      Object.values(mutated171.project.nodes).some(
        (n) => n.type === "analysis" && n.analysisType === "roc-curve",
      ),
      mutated171.report.analysesUnsupported.join(" | ") || "no unsupported",
    );
  }
}

console.log(
  `\n${checks - failures}/${checks} checks passed${skips ? `, ${skips} skipped (did not run)` : ""}.`,
);
process.exit(failures ? 1 : 0);
