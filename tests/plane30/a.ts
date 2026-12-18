/// <reference types="node" />
// Round 30 lane A (CodeRabbit burn-down 1, PRs #359-#378 range):
// pins for the findings still valid on main e2fc5b48 — verified
// present on base before fixing (each header check FAILs on base):
//
//  A1 (#359, prism.ts:1377 Minor) — the importer infers a bare
//     dataset's width (table `y_replicates`, `replicatesCount: -5`,
//     one bare `y_sd_n` dataset over 3 declared columns) but graph
//     regeneration recomputed the width from the omitted table count
//     as 0 and proposed `sem` instead of `sd`. The resolved width
//     must ride the prism index into the planner.
//  A4 (#359, pzfx-write.ts:535 Minor) — a break-only table name
//     ("\\n") that SPLITS into per-format tables is emitted as
//     "\\n (replicates)" / "\\n (values)" titles, neither of which
//     reads back blank, yet the writer counted the original name in
//     `fallbackCount` and predicted a fallback name. Fallback and
//     break counts must come from the final emitted titles (column
//     partitions and grouped mixed-format parts alike).
//  D4-followup (#369, multi-window.spec.ts:23) — guest-page
//     diagnostics were registered AFTER `pageB.goto()` (missing
//     startup errors/coverage), coverage was stopped only in the
//     destroy test, and the launch-queue test never captured the
//     guest diagnostics at all. Static pin over the spec text:
//     register before navigation, stop coverage and assert guest
//     errors in every test that opens the pair.
//
// Controls pass on base and head by design (ordinary SD/N dataset,
// unsplit break-only name). Run:
//   node --import tsx tests/plane30/a.ts
import { readFileSync } from "node:fs";
import JSZip from "jszip";
import { convertPrism } from "../../src/lib/prism";
import { planGraphRegeneration } from "../../src/lib/prism-graph-regen";
import { writePzfx } from "../../src/lib/pzfx-write";
import type { ProjectFilePayload } from "../../src/lib/project-file";
import type { TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
function check(name: string, ok: boolean, detail = "") {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "ok" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const uid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

// ── A1: inferred dataset width reaches graph regeneration ─────────────
{
  const rep = () => ({
    "@class": "DriverReplicate",
    valueType: "real",
    commonAttributes: ["NUMERIC"],
    decimalsLength: 1,
    significantDigitsCount: 7,
    lastRow: 1,
    firstRow: 0,
  });
  const z = new JSZip();
  const bareSheet = uid(11);
  const controlSheet = uid(12);
  z.file(
    "document.json",
    JSON.stringify({
      "@class": "Document",
      createdBy: { name: "Prism", version: "10.3.0" },
      formatVersion: "1-4-1",
      sheets: { data: [bareSheet, controlSheet], graphs: [uid(101), uid(102)], layouts: [], analyses: [], info: [] },
      sheetAttributesMap: {
        [bareSheet]: { title: "Bare SD N" },
        [controlSheet]: { title: "Ordinary SD N" },
        [uid(101)]: { title: "Bare graph" },
        [uid(102)]: { title: "Ordinary graph" },
      },
    }),
  );
  // Bare `y_sd_n` dataset: no replicates, no replicate ranges. The
  // table count is the unusable -5 the importer warns about and
  // ignores, so the width (3) can only come from inference.
  z.file(
    `data/sheets/${bareSheet}/sheet.json`,
    JSON.stringify({
      "@class": "DataSheet",
      title: "Bare SD N",
      table: { uid: uid(21), format: "column", dataFormat: "y_replicates", replicatesCount: -5, dataSets: [uid(22)] },
    }),
  );
  z.file(`data/tables/${uid(21)}/content.json`, JSON.stringify({ numberOfColumns: 3, numberOfRows: 2, version: 1 }));
  z.file(`data/tables/${uid(21)}/data.csv`, "1,0.1,5\n2,0.2,5\n");
  z.file(
    `data/sets/${uid(22)}.json`,
    JSON.stringify({ "@class": "DataSet", uid: uid(22), format: "y_sd_n", title: "A", attributes: ["DS_ATTR_Y"] }),
  );
  // Control: ordinary dataset carrying its replicates.
  z.file(
    `data/sheets/${controlSheet}/sheet.json`,
    JSON.stringify({
      "@class": "DataSheet",
      title: "Ordinary SD N",
      table: { uid: uid(23), format: "column", dataFormat: "y_sd_n", dataSets: [uid(24)] },
    }),
  );
  z.file(`data/tables/${uid(23)}/content.json`, JSON.stringify({ numberOfColumns: 3, numberOfRows: 2, version: 1 }));
  z.file(`data/tables/${uid(23)}/data.csv`, "1,0.1,5\n2,0.2,5\n");
  z.file(
    `data/sets/${uid(24)}.json`,
    JSON.stringify({
      "@class": "DataSet",
      uid: uid(24),
      format: "y_sd_n",
      title: "A",
      attributes: ["DS_ATTR_Y"],
      replicates: [rep(), rep(), rep()],
    }),
  );
  z.file(
    `graphs/${uid(101)}/sheet.json`,
    JSON.stringify({ "@class": "GraphSheet", title: "Bare graph", isAutoCreated: true, inputDataSets: [{ uid: uid(22) }] }),
  );
  z.file(
    `graphs/${uid(102)}/sheet.json`,
    JSON.stringify({ "@class": "GraphSheet", title: "Ordinary graph", isAutoCreated: true, inputDataSets: [{ uid: uid(24) }] }),
  );
  const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array" }));
  const converted = await convertPrism(bytes, "cr-burndown-1.prism");
  const bare = converted.prismIndex?.tables.find((t) => t.name === "Bare SD N");
  check(
    "A1a index carries the inferred dataset width (3)",
    bare?.datasetSubcolumnCounts?.[uid(22)] === 3,
    JSON.stringify(bare?.datasetSubcolumnCounts ?? null),
  );
  const plans = await planGraphRegeneration(await JSZip.loadAsync(bytes), converted);
  const barePlan = plans.find((p) => p.prismTitle === "Bare graph");
  check(
    "A1b bare y_sd_n dataset (inferred width 3) proposes sd bars, not sem",
    barePlan?.reconstructible === true && barePlan.error === "sd",
    `error=${barePlan?.error} reason=${barePlan?.reason ?? ""}`,
  );
  const controlPlan = plans.find((p) => p.prismTitle === "Ordinary graph");
  check(
    "A1c ordinary y_sd_n dataset still proposes sd (control)",
    controlPlan?.reconstructible === true && controlPlan.error === "sd",
    `error=${controlPlan?.error}`,
  );
}

// ── A4: fallback warnings come from the final emitted titles ──────────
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
  const split = pzfxIssues([
    {
      name: "\n",
      tableType: "column",
      data: { columns: ["Title", "A:Y1", "A:Y2", "B"], rows: [["r1", "1", "2", "3"]] },
    },
  ]);
  check(
    "A4a split break-only name counts both final titles and predicts no fallback",
    split.includes("2 titles with a line break") && !split.includes("fallback name (“Imported table”"),
    split,
  );
  const groupedSplit = pzfxIssues([
    {
      name: "\n",
      tableType: "grouped",
      data: {
        columns: ["Title", "G1:Mean", "G1:SD", "G1:N", "G2:Y1", "G2:Y2"],
        rows: [["r1", "1", "0.1", "5", "7", "8"]],
      },
    },
  ]);
  check(
    "A4b grouped mixed-format split counts both final titles and predicts no fallback",
    groupedSplit.includes("2 titles with a line break") && !groupedSplit.includes("fallback name (“Imported table”"),
    groupedSplit,
  );
  const unsplit = pzfxIssues([
    { name: "\n", tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } },
  ]);
  check(
    "A4c unsplit break-only name still names the fallback (control)",
    unsplit.includes("1 title with a line break") && unsplit.includes("fallback name (“Imported table”"),
    unsplit,
  );
}

// ── D4-followup: guest diagnostics lifecycle in the multi-window spec ──
{
  const spec = readFileSync(new URL("../../tests/ui/multi-window.spec.ts", import.meta.url), "utf8");
  const registered = spec.indexOf("registerPageDiagnostics(pageB)");
  const navigated = spec.indexOf("pageB.goto(URL_B)");
  check(
    "D4a guest diagnostics registered before guest navigation",
    registered >= 0 && navigated >= 0 && registered < navigated,
    `register@${registered} goto@${navigated}`,
  );
  const stops = spec.split("diagB.stopCoverage()").length - 1;
  const captures = [...spec.matchAll(/const \{[^}]*\bdiagB\b[^}]*\} = await openPair\(page\);/g)].length;
  const errorChecks = spec.split("expect(diagB.pageErrors)").length - 1;
  // Sweep 140: equality with the openPair call count, not >= 4 — a
  // fifth pair test that never captures/stops/asserts diagB must fail.
  const opens = [...spec.matchAll(/await openPair\(page\);/g)].length;
  check(
    "D4b every pair test captures diagB, stops its coverage, and asserts guest errors",
    opens > 0 && stops === opens && captures === opens && errorChecks === opens,
    `opens=${opens} stops=${stops} captures=${captures} errorChecks=${errorChecks}`,
  );
}

console.log(`\nplane30/a (cr-burndown-1): ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
