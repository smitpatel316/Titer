/// <reference types="node" />
// Sweep 137 Lane A pins (plane23/sweep137) on e5b6824b (2.7.1), re-fetched
// at lane start. Sweep 134 (merged to main: flow, graphs-stats, plugins,
// updater, ui, import/parse), sweep 135 (staging: workflows clean-step,
// Navigator search count) and sweep 136 (staging: export writers, XML
// strips) diffs/file lists read first; staging/2.7.2 file list checked —
// every file fixed here (variable-types.ts, telemetry-audit.ts, search.ts)
// is absent from `git diff origin/main...origin/staging/2.7.2`. Open #331
// (plane22/coderabbit-resume13, stacked on #322) read: Lane R bot work, no
// overlap with these modules.
//
// Areas hunted this lane (deep, past the 136 skim): variable-types /
// table-diff consumers (dataset incremental read, decimal-comma scan),
// telemetry twins (schema/usage/reliability/ingest/audit bucket + day +
// provider classifiers probed against each other), R queue
// (createEvalQueue cancel semantics probed), ⌘F search (lib/search.ts),
// delimited-import parser edges (parseDelimited probed).
// Clean on probe: r-queue cancel/snapshot semantics, dataset incremental
// gate (sameDatasetShape covers lead/sets), levelKey fast path vs
// trim().toLowerCase() on Unicode edges, decimalCommaToPoint documented
// thousands guard, telemetry row/time/count bucket twins, parseDelimited
// quoting/whitespace/BOM edges.
//
// FIXED here (§A: 11 of 13 rows FAIL on base e5b6824b, all PASS on head;
// A2b/A4d pin behavior already present on base):
//  A1 — categorical level reads crashed on a short row: entryLevelKeys,
//    categoricalLevels and renameLevel read `row[c]` and only skipped
//    null, but a row loaded from a file keeps its short length
//    (project-file readRows returns `row.slice()` for length ≤ width),
//    so the missing cell reads undefined and levelKey/cell.trim threw.
//    Every sibling reader (detectColumnType, dataset, the comma scan)
//    already reads `?? null`; the level functions now match.
//  A2 — refreshVariableTypes never settled on a table with duplicated
//    column names: the change test compared the stored type (owned by
//    the LAST same-named column) against every column's detection and
//    compared unique stored keys against a column list holding the
//    duplicate twice, so it minted a fresh TableData on every call,
//    breaking its own "returns data unchanged when nothing moves"
//    funnel contract. Both tests now skip duplicated names, as the
//    incremental `kept` reading already did.
//  A3 — ⌘F search (lib/search.ts) never found floating-note text, though
//    its header promises "every text it holds" and the Navigator search
//    (lib/project-search.ts) does search floating notes. A floating
//    note now hits as "Floating note" (no target: opening the sheet is
//    the action, like a Name/Note hit), under no filter or #n, and a
//    #n listing with no sheet note lists by its first floating note.
//  A4 — the telemetry audit checker (assertAllowlistedTelemetry) rejected
//    every payload the real builder emits: the wire shape is sparse
//    (telemetry-schema sanitizers omit zero scalars like crashes:0,
//    empty maps, unset buckets; largeOpenBuckets is nested
//    rows→time→count), but the audit demanded every field present and
//    flat "rows:time" keys. Audit now asserts present fields and
//    accepts both the nested wire shape and the legacy flat keys, so a
//    builder payload (SAMPLE_TELEMETRY_PAYLOAD) validates; unknown
//    keys/buckets/counts still throw (plane10 pins unchanged).
//
// Clean controls (§B, pass on base and head by design): level reads on
// well-formed rows; unique-name refresh identity; name/cell search hits
// and #c not matching floating-note text; the dense zero-carrying
// payload shape plane10 pins; unknown nested bucket keys refused.
//
// Standalone: `node --import tsx tests/plane23/a.ts`.
import {
  categoricalLevels,
  entryLevelKeys,
  refreshVariableTypes,
  renameLevel,
} from "../../src/lib/variable-types";
import { searchProject } from "../../src/lib/search";
import {
  ANALYSIS_TYPE_VALUES,
  ERROR_CLASSES,
  GRAPH_TYPE_VALUES,
  buildSampleTelemetryPayload,
} from "../../src/lib/telemetry-schema";
import { assertAllowlistedTelemetry, type TelemetryKeySets } from "../../src/lib/telemetry-audit";
import type { ProjectNode, TableData } from "../../src/store/types";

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

// ── A1: short rows (loaded ragged) must read as blank, not throw ───────
const ragged = {
  columns: ["Title", "G", "V"],
  rows: [
    ["r1", "Male", "1"],
    ["r2"],
    ["r3", "Female", "2"],
    [],
  ],
  variableTypes: { G: { type: "categorical", manual: true }, V: { type: "continuous", manual: false } },
} as unknown as TableData;

let entryKeys: string[] = [];
let entryThrew = false;
try {
  entryKeys = entryLevelKeys(ragged, "G");
} catch {
  entryThrew = true;
}
check("A1a entryLevelKeys tolerates short rows", !entryThrew && entryKeys.join() === "male,female", JSON.stringify(entryKeys));

let levels: { name: string; count: number }[] = [];
let levelsThrew = false;
try {
  levels = categoricalLevels(ragged, "G");
} catch {
  levelsThrew = true;
}
check(
  "A1b categoricalLevels tolerates short rows",
  !levelsThrew && levels.map((l) => `${l.name}:${l.count}`).join() === "Male:1,Female:1",
  JSON.stringify(levels),
);

let renamed: TableData | null = null;
let renameThrew = false;
try {
  renamed = renameLevel(ragged, "G", "Male", "M");
} catch {
  renameThrew = true;
}
check(
  "A1c renameLevel tolerates short rows and skips them",
  !renameThrew && renamed !== null && renamed.rows[0]?.[1] === "M" && renamed.rows[1] === ragged.rows[1] && renamed.rows[3] === ragged.rows[3],
);

// ── A2: duplicated column names settle (identity) ──────────────────────
const dupStored: TableData = {
  columns: ["Title", "A", "A"],
  rows: [
    ["r1", "1", "x"],
    ["r2", "2", "y"],
  ],
  variableTypes: { A: { type: "categorical", manual: false } },
} as TableData;
check("A2a dup names, stored type holds: refresh returns data unchanged", refreshVariableTypes(dupStored) === dupStored);

const dupBare: TableData = {
  columns: ["Title", "A", "A"],
  rows: [
    ["r1", "1", "x"],
    ["r2", "2", "y"],
  ],
} as TableData;
const dupOnce = refreshVariableTypes(dupBare);
check("A2b dup names, no stored entry: first refresh records types", dupOnce !== dupBare && dupOnce.variableTypes?.A?.type === "categorical");
check("A2c dup names: second refresh returns data unchanged", refreshVariableTypes(dupOnce) === dupOnce);

// ── A3: ⌘F search finds floating notes ─────────────────────────────────
const searchNodes = {
  t1: {
    id: "t1",
    type: "table",
    name: "Dose",
    parentId: null,
    data: { columns: ["Title", "mg"], rows: [["r1", "5"]] },
    floatingNotes: [
      { id: "fn1", text: "zebra check pH", color: "yellow", x: 0, y: 0 },
      { id: "fn2", text: "second note", color: "gray", x: 0, y: 0 },
    ],
  },
  i1: {
    id: "i1",
    type: "info",
    name: "Plate",
    parentId: null,
    notes: "buffer only",
  },
} as unknown as Record<string, ProjectNode>;
const order = ["t1", "i1"];
const zebra = searchProject(searchNodes, order, "zebra");
check("A3a floating-note text hits in an unfiltered search", zebra.length === 1 && zebra[0].where === "Floating note" && zebra[0].text === "zebra check pH", JSON.stringify(zebra));
const zebraNotes = searchProject(searchNodes, order, "#n zebra");
check("A3b floating-note text hits under the Notes filter", zebraNotes.length === 1 && zebraNotes[0].where === "Floating note");
const notesListing = searchProject(searchNodes, order, "#n").map((h) => `${h.nodeId}:${h.where}`);
check("A3c #n listing lists a floating-note-only sheet by its floating note", notesListing.includes("t1:Floating note") && notesListing.includes("i1:Note"), JSON.stringify(notesListing));

// ── A4: audit checker accepts the sparse wire shape ────────────────────
const CTX: TelemetryKeySets = {
  analysisTypes: new Set(ANALYSIS_TYPE_VALUES),
  graphTypes: new Set(GRAPH_TYPE_VALUES),
  errorClasses: new Set(ERROR_CLASSES),
};
const auditOk = (payload: unknown): boolean => {
  try {
    assertAllowlistedTelemetry(payload, CTX);
    return true;
  } catch {
    return false;
  }
};
check("A4a the builder's sample payload (crashes omitted, nested buckets) validates", auditOk(buildSampleTelemetryPayload()));

const sparseReliability = {
  v: 1,
  day: "2026-12-13",
  platform: "macos",
  arch: "arm64",
  appVersion: "2.7.1",
  osMajor: null,
  reliability: { sessionsStarted: 2, cleanExits: 2 },
};
check("A4b sparse reliability (zero scalars omitted) validates", auditOk(sparseReliability));

const sparseUsage = {
  ...sparseReliability,
  reliability: undefined,
  usage: { analysesRunByType: { anova: 1 } },
};
delete (sparseUsage as Record<string, unknown>).reliability;
check("A4c sparse usage (empty maps/buckets omitted) validates", auditOk(sparseUsage));

const nestedBadBucket = {
  ...sparseReliability,
  reliability: { sessionsStarted: 1, largeOpenBuckets: { bogus: { lt1s: 1 } } },
};
check("A4d unknown nested largeOpenBuckets rows bucket still refused", !auditOk(nestedBadBucket));

// ── §B controls (pass on base and head) ─────────────────────────────────
const tidy: TableData = {
  columns: ["Title", "G"],
  rows: [
    ["r1", "Male"],
    ["r2", "Female"],
  ],
  variableTypes: { G: { type: "categorical", manual: true } },
} as TableData;
check("B1 level reads on well-formed rows unchanged", entryLevelKeys(tidy, "G").join() === "male,female" && categoricalLevels(tidy, "G").length === 2);

const uniq: TableData = {
  columns: ["Title", "A", "B"],
  rows: [
    ["r1", "1", "x"],
    ["r2", "2", "y"],
  ],
  variableTypes: { A: { type: "continuous", manual: false }, B: { type: "categorical", manual: false } },
} as TableData;
check("B2 unique-name refresh identity unchanged", refreshVariableTypes(uniq) === uniq);

check("B3 name search still hits by name", searchProject(searchNodes, order, "Dose").some((h) => h.where === "Name"));
check("B4 cells-only filter does not match floating-note text", searchProject(searchNodes, order, "#c zebra").length === 0);
check("B5 cell search still hits typed values", searchProject(searchNodes, order, "5").some((h) => h.where.endsWith("row 1")));

const densePayload = {
  v: 1,
  day: "2026-12-13",
  platform: "macos",
  arch: "arm64",
  appVersion: "2.7.1",
  osMajor: 15,
  usage: {
    analysesRunByType: { anova: 3 },
    graphsCreatedByType: { "xy-scatter": 2 },
    importsByFormat: { csv: 1, xlsx: 0 },
    exportsByFormat: { csv: 0 },
    tableSizeBuckets: { lt100: 1 },
    aiChatDaysByProviderClass: { anthropic: 0 },
    mcpDistinctToolsBucket: "0",
    pluginsEnabledBucket: "0",
    flowJoUsedDays: 0,
  },
  reliability: {
    sessionsStarted: 2,
    cleanExits: 2,
    crashes: 0,
    refusedLaunches: 0,
    errorClasses: { "unhandled-rejection": 1 },
    coldStartBucket: { lt1s: 1 },
    largeOpenBuckets: {},
    updateStages: { check: { ok: 1, fail: 0 } },
  },
};
check("B6 dense zero-carrying payload (plane10 shape) still validates", auditOk(densePayload));

const flatLegacy = {
  ...densePayload,
  reliability: { ...densePayload.reliability, largeOpenBuckets: { "b10k_100k:2_5s": 1 } },
};
check("B7 legacy flat largeOpenBuckets key still validates", auditOk(flatLegacy));
check("B8 unknown top-level key still refused", !auditOk({ ...sparseReliability, installId: "abc" }));

console.log(`\nplane23/a: ${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
