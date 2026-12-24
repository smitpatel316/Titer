/// <reference types="node" />
// Seq 971 (Helix 1.1.8 clean-room, Plane spec only): the sample project
// regroups its tables into named folders (Cells / Mice / Omics /
// Patients, seq 954 folders) and gains a Shapiro-Wilk normality demo on
// the day-21 tumor volumes, before their ANOVA. Standalone:
//   node --import tsx tests/helix118/seq971-sample.ts
// Pins: every table in exactly one known folder, no non-table carries a
// folder, the shipped .hlx opens clean (not "updated") with folders and
// the normality analysis intact, folders persist on save/reopen, and the
// normality analysis computes one W/P row per treatment arm.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import { groupTablesByFolder } from "../../src/lib/table-folders";
import { runAnalysis } from "../../src/stats";
import { startR } from "../../src/stats/webr";
import { sampleProject } from "../sample-project";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};

const { nodes, tableFolders } = sampleProject;
const tables = Object.values(nodes).filter((n) => n.type === "table");

check(
  "folders are Cells/Mice/Omics/Patients in story order",
  JSON.stringify(tableFolders?.map((f) => f.name)) === JSON.stringify(["Cells", "Mice", "Omics", "Patients"]),
  JSON.stringify(tableFolders),
);
const folderIds = new Set(tableFolders?.map((f) => f.id));
check(
  "every sample table sits in a known folder",
  tables.every((t) => t.folderId !== undefined && folderIds.has(t.folderId)),
  tables
    .filter((t) => !t.folderId || !folderIds.has(t.folderId))
    .map((t) => t.id)
    .join(","),
);
check(
  "no analysis/graph/figure carries a folderId",
  Object.values(nodes).every((n) => n.type === "table" || n.folderId === undefined),
);
const grouped = groupTablesByFolder(tables, tableFolders ?? []);
check(
  "folder sizes are 3/9/3/5 with nothing ungrouped",
  JSON.stringify(grouped.map((g) => g.tables.length)) === JSON.stringify([3, 9, 3, 5]) &&
    grouped.ungrouped.length === 0,
  JSON.stringify(grouped.map((g) => [g.folder.name, g.tables.map((t) => t.id)])),
);
check("the nested-replicates table groups with the mice", nodes["t-nested"].folderId === "folder-mice");

const normality = nodes["a-volume-normality"];
check(
  "normality demo is a Shapiro-Wilk analysis on the day-21 volumes",
  normality?.type === "analysis" &&
    normality.parentId === "t-volume" &&
    normality.analysisType === "shapiro-wilk" &&
    (normality.analysisParams as { test?: string } | undefined)?.test === "shapiro-wilk",
  JSON.stringify(normality),
);

// The shipped file: opens clean, and a save/reopen keeps folders +
// folderIds + the normality analysis exactly.
const shipped = readFileSync(new URL("../../samples/Titer Sample.hlx", import.meta.url), "utf8");
const opened = parseProjectText(shipped);
check("shipped sample opens without repair/update", !("error" in opened) && opened.updated === false);
if (!("error" in opened)) {
  check(
    "shipped sample carries the four folders",
    JSON.stringify(opened.project.tableFolders) === JSON.stringify(tableFolders),
  );
  const reopened = parseProjectText(serializeProjectFile(opened.project));
  check(
    "folders persist on save/reopen",
    !("error" in reopened) &&
      reopened.updated === false &&
      JSON.stringify(reopened.project.tableFolders) === JSON.stringify(tableFolders) &&
      tables.every((t) => reopened.project.nodes[t.id]?.folderId === t.folderId) &&
      reopened.project.nodes["a-volume-normality"]?.analysisType === normality.analysisType &&
      reopened.project.nodes["a-volume-normality"]?.parentId === normality.parentId &&
      JSON.stringify(reopened.project.nodes["a-volume-normality"]?.analysisParams) ===
        JSON.stringify(normality.analysisParams),
  );
}
const size = statSync(new URL("../../samples/Titer Sample.hlx", import.meta.url)).size;
check("sample file size stays sane (< 1.1 MB)", size < 1_100_000, `${size} bytes`);

// The demo computes: one finite W in (0, 1] and P in [0, 1] per arm.
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));
const outcome = await runAnalysis("shapiro-wilk", nodes["t-volume"].data!, normality.analysisParams);
check("normality demo computes without error", !("error" in outcome), "error" in outcome ? outcome.error : "");
if (!("error" in outcome)) {
  const rows = outcome.normality ?? [];
  check(
    "one normality row per treatment arm, W/P in range",
    rows.length === 4 && rows.every((r) => r.w !== null && r.w > 0 && r.w <= 1 && r.p !== null && r.p >= 0 && r.p <= 1),
    JSON.stringify(rows),
  );
  console.log(`     ${rows.map((r) => `${r.group}: W=${r.w?.toFixed(4)} P=${r.p?.toFixed(4)}`).join("; ")}`);
}

console.log(`seq971-sample: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
