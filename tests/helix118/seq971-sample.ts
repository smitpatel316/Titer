/// <reference types="node" />
// Seq 971 (Helix 1.1.8 clean-room, Plane spec only): the sample project
// regroups its tables into named folders (Cells / Mice / Omics /
// Patients, seq 954 folders) and gains a Shapiro-Wilk normality demo on
// the day-21 tumor volumes, before their ANOVA. Standalone:
//   node --import tsx tests/helix118/seq971-sample.ts
// Pins: every table in exactly one known folder, no non-table carries a
// folder, the shipped .hlx opens clean (not "updated") with folders and
// the normality analysis intact, folders persist on save/reopen, the
// shipped day-21 table values deep-equal the generated ones, and the
// normality analysis computes one W/P row per treatment arm — exact arm
// labels in order, exact n per arm (Mouse 4's exclusion honoured), on
// both the generated and the shipped table, with identical W/P rows.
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

// Sweep 170: the arms and the exclusion the normality pin below
// relies on, stated exactly — a swapped arm or a dropped exclusion
// must fail here, not slip through W/P ranges. Mouse 4's 86 mm³ in
// the low-dose column (row 3, column 2) is excluded, so that arm
// runs on n=9 and the others on n=10.
const expectedArms = [
  { group: "Vehicle", n: 10 },
  { group: "HLX-101 10 mg/kg", n: 9 },
  { group: "HLX-101 30 mg/kg", n: 10 },
  { group: "Gemcitabine", n: 10 },
];
check(
  "day-21 table columns are the four arms in order, Mouse 4 excluded",
  JSON.stringify(nodes["t-volume"].data?.columns) ===
    JSON.stringify(["Title", ...expectedArms.map((a) => a.group)]) &&
    JSON.stringify(nodes["t-volume"].data?.excluded) === JSON.stringify(["3,2"]) &&
    nodes["t-volume"].data?.rows[3]?.[0] === "Mouse 4" &&
    nodes["t-volume"].data?.rows[3]?.[2] === "86",
  JSON.stringify(nodes["t-volume"].data?.excluded),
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
  // Sweep 170: shipped-file drift in the day-21 values (or its
  // exclusion) passed the old pin, which only ran the generator's
  // data. The parsed shipped table must deep-equal the generated
  // one, JSON-normalised (the file envelope's savedAt is not part
  // of the parsed project, so it cannot differ here).
  check(
    "shipped day-21 table values match the generated sample exactly",
    JSON.stringify(opened.project.nodes["t-volume"]?.data) ===
      JSON.stringify(JSON.parse(JSON.stringify(nodes["t-volume"].data))),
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
// Sweep 170: exact per-arm W/P constants are deliberately NOT pinned
// here — they come from R's shapiro.test over seeded generator data,
// and deriving them by reading alone (without running) would be
// inventing numbers. Instead the pin is structural and exact where
// reading can be exact: arm labels in order, n per arm (so the
// Mouse 4 exclusion is honoured in the run, not just in the table),
// and the shipped table computing byte-identical W/P rows to the
// generated one (so shipped drift or an arm swap fails).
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
  check(
    "normality rows are the four arms in order",
    JSON.stringify(rows.map((r) => r.group)) === JSON.stringify(expectedArms.map((a) => a.group)),
    JSON.stringify(rows.map((r) => r.group)),
  );
  check(
    "n per arm is 10/9/10/10 (Mouse 4 exclusion honoured)",
    JSON.stringify(outcome.groups.map((g) => ({ group: g.name, n: g.n }))) === JSON.stringify(expectedArms),
    JSON.stringify(outcome.groups.map((g) => [g.name, g.n])),
  );
  console.log(`     ${rows.map((r) => `${r.group}: W=${r.w?.toFixed(4)} P=${r.p?.toFixed(4)}`).join("; ")}`);
  if (!("error" in opened)) {
    const shippedOutcome = await runAnalysis(
      "shapiro-wilk",
      opened.project.nodes["t-volume"].data!,
      opened.project.nodes["a-volume-normality"]?.analysisParams,
    );
    check(
      "shipped sample normality rows match the generated ones exactly",
      !("error" in shippedOutcome) &&
        JSON.stringify(shippedOutcome.normality ?? []) === JSON.stringify(rows) &&
        JSON.stringify(shippedOutcome.groups.map((g) => ({ group: g.name, n: g.n }))) ===
          JSON.stringify(expectedArms),
      "error" in shippedOutcome ? shippedOutcome.error : JSON.stringify(shippedOutcome.normality),
    );
  }
}

console.log(`seq971-sample: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
