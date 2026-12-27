// `.prism` → `.hlx` converter core (in-app).
//
// Reads a Prism 10 `.prism` file (a ZIP of JSON + CSVs) and builds the Titer
// project it holds: data tables with their values, and the analyses Titer
// offers, with their parameters. Graphs and layouts are NOT transferred —
// Prism stores them in an undocumented binary blob — and neither are
// fitted results: Titer recomputes every analysis from the table when the
// file opens, so results always match the data.
//
// Ported from the standalone converter CLI (branch `feat/prism-converter-cli`,
// `converter/src/prism.ts` — 510/510 checks on the 66-file public corpus,
// 41/41 synthetic), with two post-rebase corrections the CLI predates:
//   1. The Nov 10 rebase adopted upstream survival and dropped the TS
//      log-rank: the registry key is now `"survival"`, not
//      `"survival-log-rank"` (which `parseProjectFile` now flags as an
//      unknown test). The importer emits `"survival"` with
//      `{ curveTest: "logrank", correction: "holm" }`.
//   2. Prism `survival` tables import as Titer tableType `"survival"` —
//      as `.pzfx` import does, and as the analysis picker expects — not
//      `"xy"` as the pre-rebase CLI wrote.
// The desktop importer and the standalone converter CLI share this file.
//
// The field-by-field mapping lives in the vault:
//   ~/workspace/helix-vault/Research/Prism 10 to hlx mapping.md
// That doc is the spec; this file implements it. Anything the doc marks
// unknown is a warning here, never a guess.
//
// Clean-room: written from files Prism wrote, never from Prism's program.
// The source file is only ever read, never written.

import JSZip from "jszip";
import { readZipEntryTextCapped, ZipEntryTooLargeError } from "./zip-capped";
import type { ProjectFilePayload } from "./project-file";
import type { ProjectNode, TableData, TableType } from "../store/types";
import type { AnalysisParams, AnalysisType, NonlinearModel, NonlinearRegressionParams } from "../stats/types";
import { modelSpec } from "../stats/xy/nonlinear-fit";
import { parseCsv } from "./prism-csv";
import { parseDateCell, parseElapsedCell, prismDateTimeConversion, type XColumnFormat, type XConversion } from "./date-time";
import { newConstantId, readInfoConstants } from "./info-sheets";
import { summarySubcolumns, type SummaryFormat } from "./summary-format";
import { pairKey } from "./columns";
import { parseCell } from "./numeric";

export interface ConvertIssue {
  severity: "error" | "warning";
  message: string;
}

export interface ConvertReport {
  source: string;
  /** Prism version that wrote the file, from document.json. */
  prismVersion: string;
  formatVersion: string;
  /** Tables transferred, in file order. */
  tables: string[];
  /** Analysis nodes transferred, in file order. */
  analyses: string[];
  /** Analyses present in the file that Titer doesn't offer (named, not dropped). */
  analysesUnsupported: string[];
  graphsNotTransferred: number;
  layoutsNotTransferred: number;
  /** Graph sheets not transferred, by their sheetAttributesMap titles
   *  (an untitled sheet is labelled by uid) — named, not just counted.
   *  Optional so reports built by hand before this field existed stay
   *  valid; the converter always sets it. */
  graphNamesNotTransferred?: string[];
  /** Layout sheets not transferred, named the same way. */
  layoutNamesNotTransferred?: string[];
  infoSheets: number;
  /** Info sheets transferred, in file order. */
  infoSheetNames: string[];
  orphanSheetsIgnored: number;
  unreferencedTablesIgnored: number;
  /** Graphs the regen planner could rebuild, when plans were computed for
   *  this report (see `formatReport`'s pointer). Unset when no planning ran. */
  regenerableGraphs?: number;
  issues: ConvertIssue[];
}

/** One imported table, as the graph-regen planner needs it: which Prism
 *  datasets feed it, and the formats the sidecar mapping reads. Built by
 *  `convertPrism` alongside the nodes (the tableUid→nodeId map the
 *  planner resolves a graph's `inputDataSets` through). */
export interface PrismTableIndexEntry {
  sheetUid: string;
  tableUid: string;
  nodeId: string;
  name: string;
  /** Prism `table.format` as written ("column" | "xy" | "grouped" | "survival" | "contingency" | "nested" | …). */
  format: string;
  /** Prism `table.dataFormat` as written ("y_sd_n", "y_replicates", …). */
  dataFormat: string;
  /** Dataset uids of the table, in file order. */
  datasetUids: string[];
  /** Emitted Titer column names per dataset uid — the columns each
   *  dataset became, in file order. An analysis names its input
   *  dataset, not a column, so the importer resolves the dataset
   *  through this map (the first column is the dataset's mean column
   *  for summary formats). */
  datasetColumns: Record<string, string[]>;
  /** Emitted data-column index per dataset uid (0-based among the
   *  table's data columns, X first) — the position each dataset's
   *  columns occupy in the imported table. Titer tables may hold two
   *  columns with one title (a real Prism file can too), so a name
   *  alone can't say which same-titled dataset an analysis belongs
   *  to; the importer records the position, and the regression runner
   *  uses it (TITER-588 follow-up). */
  datasetColumnIndexes?: Record<string, number[]>;
  /** Resolved subcolumn width per dataset uid — the layout count the
   *  importer actually used, including a width inferred from the
   *  declared columns / CSV width when the dataset's own ranges were
   *  malformed or its count came only from an unusable table
   *  replicatesCount. The regen planner must plan from this width,
   *  never re-derive one from the original metadata (which reads 0
   *  for exactly those inferred datasets). */
  datasetSubcolumnCounts?: Record<string, number>;
  replicatesCount?: number;
}

/** What `convertPrism` exposes for the graph-regen planner
 *  (`src/lib/prism-graph-regen.ts`): the imported tables and the
 *  nonlinear-regression analysis each input dataset got, if any. */
export interface PrismIndex {
  tables: PrismTableIndexEntry[];
  /** Imported nonlinear-regression analysis node id, by input dataset uid. */
  analysisNodeByDatasetUid: Record<string, string>;
  /** Imported nonlinear fit nodes keyed by the owning Prism analysis sheet UID. */
  nonlinearNodesBySheetUid?: Record<string, string[]>;
  /** Imported alternate models, kept separate from primary nodes and graph links. */
  alternateNonlinearNodesBySheetUid?: Record<string, string[]>;
  /** Imported analysis node id, by fitted-line dataset uid — linked
   *  through the owning analysis's result sheet/table metadata (the
   *  "Line" result sheet's data sheet holds the line dataset), never
   *  through the raw Y dataset. Only unambiguous links live here: an
   *  analysis that yielded exactly one imported node. A line dataset
   *  claimed by more than one analysis lands in
   *  `ambiguousLineDatasetUids` instead (TITER-590 follow-up). */
  analysisNodeByLineDatasetUid: Record<string, string>;
  /** Fitted-line dataset uids claimed by more than one analysis — no
   *  single owning analysis can be named, so the regen planner reports
   *  a graph using one as unsupported instead of linking a wrong fit. */
  ambiguousLineDatasetUids: string[];
  /** Input dataset uids fitted by more than one imported analysis (the
   *  shared dataset-to-analysis map holds only the last writer). A
   *  graph whose fitted line can't be resolved through the line map
   *  and whose raw dataset is listed here is ambiguous — the planner
   *  reports it instead of trusting the last writer. */
  multiFitDatasetUids: string[];
  /** Lane D (seq962 successor): ROC-curve result dataset uid -> the
   *  imported truth/score table + ROC analysis node. Prism's auto ROC
   *  graph plots the analysis's "ROC curve" result dataset, not a
   *  source table, so the regen planner resolves it through here and
   *  rebuilds Titer's roc-curve graph on the truth/score table. Only
   *  datasets of a result view named "ROC curve" with a graph
   *  (graphId >= 0) are recorded — Area / Sensitivity & Specificity
   *  result datasets never map. A dataset claimed by two ROC analyses
   *  is removed (ambiguous), never re-pointed. */
  rocGraphByResultDatasetUid?: Record<string, { tableNodeId: string; analysisNodeId: string }>;
  /** Lane A (graph regen 14/27 -> 27/27): result-view dataset uid ->
   *  the imported source table + analysis node + Prism result view
   *  name, for the auto graphs Prism draws from an analysis's result
   *  datasets rather than a source table (estimation plot, MLR
   *  actual-vs-predicted / residual / parameter covariance,
   *  correlation Pearson r / XY data, survival proportions). Only
   *  whitelisted graphed views are recorded (see
   *  linkResultGraphDatasets); a dataset claimed by two analyses or
   *  two views is removed (ambiguous), never re-pointed. */
  resultGraphByDatasetUid?: Record<
    string,
    { tableNodeId: string; analysisNodeId: string; viewName: string }
  >;
}

export interface ConvertResult {
  project: ProjectFilePayload;
  report: ConvertReport;
  /** The imported tables + analyses, for the graph-regen planner. */
  prismIndex?: PrismIndex;
  /** Graph-regen plans, when the caller computed them (see
   *  `planGraphRegeneration` in `src/lib/prism-graph-regen.ts`). */
  graphPlans?: import("./prism-graph-regen").GraphPlan[];
}

// ── Prism document shapes (only the fields the converter reads) ─────────

interface PrismDocument {
  createdBy?: { version?: string };
  formatVersion?: string;
  sheets?: {
    graphs?: string[];
    layouts?: string[];
    analyses?: string[];
    info?: string[];
    data?: string[];
  };
  sheetAttributesMap?: Record<string, { title?: string | { string?: string } }>;
}

interface PrismDataSheet {
  /** Sheet title — a plain string, or a rich-text object (see PrismDataSet). */
  title?: string | { string?: string };
  table?: {
    "@class"?: string;
    uid?: string;
    format?: string;
    dataFormat?: string;
    replicatesCount?: number;
    dataSets?: string[];
    xDataSet?: string;
    rowTitlesDataSet?: string;
  };
}

interface PrismDataSet {
  /**
   * The dataset's title. Usually a plain string — but Prism sometimes
   * writes a rich-text object `{ string, version, formatting }` (seen in
   * real files: dose-curve, dilution, ELISA). `plainTitle` unwraps it.
   */
  title?: string | { string?: string };
  format?: string;
  /** Multiple Variables (VariableDataSet): the variable's type —
   *  "continuous" | "categorical" | "label" (seq701 specimen; the
   *  writer emits the same shape) — and whether it was set by hand.
   *  Sweep 162: the importer reads both back (see the table loop);
   *  before that a manual numeric-coded categorical re-imported as
   *  continuous and a manual label was lost. */
  currentType?: string;
  isManual?: boolean;
  replicates?: { cellAttributes?: PrismCellAttributes[] }[];
  /** `y_replicates` datasets carry this instead of `replicates`: a list of
   *  ranges, each covering one or more replicate subcolumns ("0~1" = two,
   *  "2" = one). */
  "replicate ranges"?: { range?: string; replicate?: { cellAttributes?: PrismCellAttributes[] } }[];
  /** Survival X datasets carry this: how their dates become durations. */
  dateTimeConversion?: { units?: string; zeroDate?: string };
}

/** One `cellAttributes` entry on a Prism replicate: the rows it covers
 *  ("8", or an inclusive range "9~10") and the attributes those cells
 *  carry. An entry whose attributes include `"EXCLUDED"` is a
 *  struck-through cell (BUG-10) — real Prism stores exclusions here, in
 *  the dataset JSON; `data.csv` still holds the excluded values as plain
 *  numbers. Entries with empty attributes are formatting runs, not
 *  exclusions. */
interface PrismCellAttributes {
  rows?: string;
  attributes?: string[];
}

/** A table's `replicatesCount`, validated: a whole number from 0 to the
 *  import ceiling (MAX_PRISM_DECLARED, below) — anything else (negative,
 *  fractional, over the ceiling, not a number) is undefined, and the
 *  caller warns and treats the count as absent/unknown. The raw sheet
 *  number was trusted before: a grouped table with replicatesCount 1e9
 *  fabricated that many subcolumns per group (the hang/OOM the range
 *  cap was meant to close, via a different field), and a negative or
 *  fractional count shifted the CSV cursor backwards/fractionally so
 *  following datasets read the wrong columns (sweep 136). */
function sanitizedReplicatesCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_PRISM_DECLARED)
    return undefined;
  return value;
}

/**
 * The pure helpers below are exported for the unit tests
 * (tests/unit-helpers.ts) — the converter only uses them internally, and
 * nothing else should import them. They are the abstract layer: given a
 * known input shape, their output is pinned by tests so any file Prism
 * sends in behaves the same way.
 */
export function replicateCount(set: PrismDataSet, table: PrismDataSheet["table"]): number {
  if (Array.isArray(set.replicates)) return set.replicates.length;
  const ranges = set["replicate ranges"];
  if (Array.isArray(ranges)) {
    return ranges.reduce((n, r) => {
      const m = /^(\d+)(?:~(\d+))?$/.exec(r.range ?? "");
      if (!m) return n;
      return n + (m[2] === undefined ? 1 : Number(m[2]) - Number(m[1]) + 1);
    }, 0);
  }
  return sanitizedReplicatesCount(table?.replicatesCount) ?? 0;
}

/**
 * Problems with a dataset's "replicate ranges": strings that don't parse
 * as a range, reversed ranges ("2~0"), and ranges wider than the import
 * ceiling. A dataset with problems has an
 * UNKNOWN subcolumn count — the layout step infers it from the file's
 * dims or refuses the table; it must never silently count 0 and shift
 * the next dataset. `replicateCount` above still skips bad ranges when
 * called directly (its unit pin says so), but the converter never calls
 * it on a dataset with problems — it checks this first.
 */
export function replicateRangeProblems(set: PrismDataSet): string[] {
  const problems: string[] = [];
  const ranges = set["replicate ranges"];
  if (!Array.isArray(ranges)) return problems;
  for (const r of ranges) {
    const raw = r.range ?? "";
    const m = /^(\d+)(?:~(\d+))?$/.exec(raw);
    if (!m) {
      problems.push(`“${raw}” isn't a replicate range`);
      continue;
    }
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    if (m[2] !== undefined && b < a) {
      problems.push(`“${raw}” is reversed (start after end)`);
    } else if (!Number.isSafeInteger(a) || !Number.isSafeInteger(b)) {
      problems.push(`“${raw}” isn't a replicate range`);
    } else if (b - a + 1 > MAX_PRISM_DECLARED) {
      // A range wider than the import ceiling (MAX_PRISM_DECLARED, capped
      // declared counts below) can never be laid out — "0~999999999" read
      // as a billion subcolumns and the emission loops walked them all.
      // Flagged here, it makes the dataset's count unknown like any other
      // malformed range: inferred from the declared width, or refused.
      problems.push(`“${raw}” spans more than ${MAX_PRISM_DECLARED.toLocaleString()} subcolumns, over the import ceiling`);
    }
  }
  return problems;
}

/**
 * Parse a Prism `cellAttributes` `rows` value: a single row ("8") or an
 * inclusive range ("9~10"). Reject unsafe indices, reversed ranges, and
 * oversized ranges before allocating the result.
 */
export function parseExcludedRows(value: string): number[] | null {
  const m = /^(\d+)(?:~(\d+))?$/.exec(value.trim());
  if (!m) return null;
  const a = Number(m[1]);
  if (!Number.isSafeInteger(a)) return null;
  if (m[2] === undefined) return [a];
  const b = Number(m[2]);
  if (!Number.isSafeInteger(b) || b < a || b - a > 1_000_000) return null;
  const rows: number[] = [];
  for (let r = a; r <= b; r++) rows.push(r);
  return rows;
}

/**
 * A dataset's excluded (struck-through) rows, per subcolumn — real
 * Prism's representation (BUG-10): `cellAttributes` entries whose
 * attributes include `"EXCLUDED"`, inside `replicates[i]` (one replicate
 * per subcolumn) or `replicate ranges[i].replicate` (one replicate per
 * run of subcolumns). An entry applies to EVERY subcolumn its replicate
 * covers — there is no per-subcolumn index in the entry, and Prism
 * splits ranges where per-subcolumn exclusion patterns differ (seen in
 * capsanoicids S7: range 3 EXCLUDED rows 9~10, range 4~5 row 10 only).
 * `count` is the dataset's resolved subcolumn count; rows past
 * `rowCount` can't be cells. Problems are human-readable reasons an
 * entry couldn't be used — the caller warns about them and the cells
 * stay live, never silently dropped.
 */
export function excludedRowsBySubcolumn(
  set: PrismDataSet,
  count: number,
  rowCount: number,
): { excluded: Set<number>[]; problems: string[] } {
  const excluded = Array.from({ length: count }, () => new Set<number>());
  const problems: string[] = [];
  const apply = (subcolumns: number[], cellAttributes: PrismCellAttributes[] | undefined, where: string) => {
    for (const entry of cellAttributes ?? []) {
      if (!(entry.attributes ?? []).includes("EXCLUDED")) continue;
      const rows = typeof entry.rows === "string" ? parseExcludedRows(entry.rows) : null;
      if (rows === null) {
        problems.push(
          `excluded-cells entry “${entry.rows ?? ""}” (${where}) doesn't parse as a row or row range; those cells were left live`,
        );
        continue;
      }
      for (const r of rows) {
        if (r >= rowCount) {
          problems.push(
            `excluded-cells entry row ${r} (${where}) is past the table's ${rowCount} rows; it was left out`,
          );
          continue;
        }
        for (const s of subcolumns) excluded[s]?.add(r);
      }
    }
  };
  if (Array.isArray(set.replicates) && set.replicates.length > 0) {
    set.replicates.forEach((rep, i) => {
      if (i < count) apply([i], rep?.cellAttributes, `subcolumn ${i + 1}`);
    });
  } else if (Array.isArray(set["replicate ranges"])) {
    for (const entry of set["replicate ranges"]) {
      const m = /^(\d+)(?:~(\d+))?$/.exec(entry.range ?? "");
      if (!m) continue; // malformed ranges are already refused upstream
      const a = Number(m[1]);
      const b = m[2] === undefined ? a : Number(m[2]);
      const subs: number[] = [];
      for (let s = a; s <= b && s < count; s++) subs.push(s);
      apply(subs, entry.replicate?.cellAttributes, `replicate range “${entry.range ?? ""}”`);
    }
  }
  return { excluded, problems };
}

/** Subcolumns a Prism dataFormat spans when its shape is fixed — the
 *  count a MISSING dataset is skipped by (its JSON is gone, so no
 *  replicates/ranges can be read). `y_replicates` isn't here: its count
 *  varies, so it uses the table's replicatesCount instead; anything
 *  else is unknown and goes to the dims inference. */
const DATAFORMAT_SUBCOLUMNS: Record<string, number> = {
  y_single: 1,
  y_sd_n: 3,
  y_se_n: 3,
  y_cv_n: 3,
  y_sd: 2,
  y_se: 2,
  y_cv: 2,
  y_plus_minus: 3,
  y_high_low: 3,
};

function readPrismFitModel(source: PrismFitModel | undefined): {
  params: Pick<NonlinearRegressionParams, "model" | "fixed" | "bounds">;
  unsupported: string[];
} | undefined {
  const equation = (source?.equation?.name ?? "").trim();
  const constraints = source?.constraints ?? {};
  const origin = equation === "Line through point (X0, Y0)" &&
    ["X0", "Y0"].every((axis) => constraints[axis]?.type === "CONST" && constraints[axis]?.value === 0);
  const model = origin ? "line-through-origin"
    : Object.hasOwn(NONLINEAR_MODELS, equation) ? NONLINEAR_MODELS[equation] : undefined;
  if (!model) return undefined;
  const spec = modelSpec(model);
  const fixed: Record<string, number> = {};
  const bounds: NonNullable<NonlinearRegressionParams["bounds"]> = {};
  const unsupported: string[] = [];
  for (const [key, constraint] of Object.entries(constraints)) {
    if (origin && (key === "X0" || key === "Y0")) continue;
    let term = key;
    if (key === "IC50" && spec.terms.includes("EC50")) term = "EC50";
    if (key === "LogIC50" && spec.terms.includes("LogEC50")) term = "LogEC50";
    const value = constraint?.value;
    if (!spec.terms.includes(term) || typeof value !== "number" || !Number.isFinite(value)) {
      unsupported.push(key);
    } else if (constraint.type === "CONST" && (spec.kind === "nls" || model === "line-through-origin")) {
      fixed[term] = value;
    } else if (spec.kind === "nls" && constraint.type === "GREATER") {
      bounds[term] = [value, null];
    } else if (spec.kind === "nls" && constraint.type === "LESS") {
      bounds[term] = [null, value];
    } else {
      unsupported.push(key);
    }
  }
  return {
    params: { model, ...(Object.keys(fixed).length ? { fixed } : {}), ...(Object.keys(bounds).length ? { bounds } : {}) },
    unsupported,
  };
}

/**
 * One entry of a Prism sheet's `inputDataSets`, in either encoding real
 * files use. Real Prism 11 writes GRAPH sheets' entries as BARE UID
 * STRINGS (seq 313 — verified on every real .prism graph sheet in the
 * public corpus) and ANALYSIS sheets' as {uid, title, idx} OBJECTS
 * (same corpus). Both are accepted everywhere an input is resolved, so
 * a bare string can never silently drop a dataset or a graph→analysis
 * link. Titer's own writer emits objects for analysis sheets, matching
 * real Prism; it writes no graph sheets (known ceiling, seq 289).
 */
export type PrismInputDataSet =
  | string
  | { uid?: string; title?: string | { string?: string }; idx?: string };

/** The dataset uid of an `inputDataSets` entry, in either encoding. */
export function inputDatasetUid(entry: PrismInputDataSet | undefined): string | undefined {
  if (typeof entry === "string") return entry;
  return entry?.uid;
}

interface PrismAnalysisSheet {
  /** Sheet title — a plain string, or a rich-text object (see PrismDataSet). */
  title?: string | { string?: string };
  analysisClass?: string;
  inputSheets?: { uid?: string; title?: string }[];
  inputDataSets?: PrismInputDataSet[];
  /** The analysis's result sheets (e.g. "Tabular results", "Line") —
   *  the "Line" sheet's data sheet holds the derived line dataset(s). */
  resultSheets?: { uid?: string; title?: string }[];
}

/** One analysis result sheet (`analyses/<uid>/result_sheets/<uid>.json`):
 *  an AnalysisView whose `dataSheet` is the data sheet holding that
 *  result's datasets — the "Line" sheet's data sheet holds the fitted
 *  line dataset(s) for the analysis. */
interface PrismAnalysisView {
  dataSheet?: string;
  /** Result view name ("ROC curve", "Area", "Line", …). */
  name?: string;
  /** >= 0 when Prism auto-created a graph for this result view. */
  graphId?: number;
}

interface PrismFitModel {
  equation?: { name?: string };
  /** Multiple linear regression (seq 963): LS model over named variables. */
  regressionType?: string;
  dependentVariable?: { col?: { uid?: string; title?: string } };
  modelDef?: {
    componentType?: string;
    variables?: { col?: { uid?: string; title?: string } }[];
  }[];
  weighting?: { type?: string };
  /** Multiple linear regression (seq 963): each variable's type. */
  variableInfo?: { variable?: { col?: { uid?: string; title?: string } }; variableType?: string }[];
  /** Simple linear regression: force the line through a fixed point. */
  constrainLineToFixedPoint?: boolean;
  fixedPoint?: { x?: number; y?: number };
  constraints?: Record<string, { type?: string; value?: number }>;
}

interface PrismAnalysisParameters {
  analysisClass?: string;
  content?: {
    model?: PrismFitModel;
    modelComparison?: { type?: string; method?: string; alpha?: number; modelToCompare?: PrismFitModel };
    data?: {
      handleReplicatesAs?: string;
      /** ROC (seq963 specimen): the control/patient score datasets. */
      controlID?: { col?: { uid?: string; title?: string } };
      patientID?: { col?: { uid?: string; title?: string } };
      range?: {
        minX?: { enabled?: boolean; value?: unknown };
        maxX?: { enabled?: boolean; value?: unknown };
      };
    };
    /** Simple linear regression: extra calculations. */
    calc?: {
      xCI?: { enabled?: boolean; y?: number };
      yCI?: { enabled?: boolean; x?: number };
      interpolation?: boolean;
      modelComparisonTest?: boolean;
      departureFromLinearityTest?: boolean;
      /** One-sample tests: the hypothetical value. */
      hypotheticalValue?: number;
      /** Contingency (seq 963): method + calculated extras. */
      method?: string;
      oddsRatio?: { calculate?: boolean; ciMethod?: string };
      relativeRisk?: { calculate?: boolean };
      differenceBetweenProportions?: { calculate?: boolean };
      proportions?: { calculate?: boolean };
      associationMeasures?: { calculate?: boolean };
      /** Descriptive statistics (seq963 specimen): the calc checkboxes. */
      sum?: boolean;
      mean?: boolean;
      meanCI?: boolean;
      coefficientOfVariation?: boolean;
      skewnessAndKurtosis?: boolean;
      minMaxRange?: boolean;
      median?: boolean;
      medianCI?: boolean;
      percentiles?: boolean;
      geometricMean?: boolean;
      geometricMeanCI?: boolean;
      harmonicMean?: boolean;
      harmonicMeanCI?: boolean;
      quadraticMean?: boolean;
      quadraticMeanCI?: boolean;
      /** Survival: which curve comparisons were asked for. */
      twoGroupsLogrankTest?: boolean;
      twoGroupsGehanBreslowWilcoxonTest?: boolean;
    };
    /** Seq 704: group-comparison design (t tests, one/two-way ANOVA). */
    experimentalDesign?: string;
    options?: {
      swapDirection?: boolean;
      pValueTailType?: string;
      significanceLevel?: number;
      includeInteractionTerm?: boolean;
      /** Correlation (seq 963): listwise vs pairwise-complete, CI level. */
      excludeIncompleteRows?: boolean;
      confidenceLevel?: number;
      /** Descriptive (seq963): the percentile level (specimen 90). */
      percentileLevel?: number;
      /** ROC (seq963): PERCENTAGE | FRACTION, CI method (WILSON_BROWN). */
      reportResultsAs?: string;
      confidenceMethod?: string;
      /** Nested t/ANOVA (seq963b): df method + zero-random-effect. */
      dfMethod?: string;
      zeroRandomEffect?: string;
    };
    /** Correlation (seq963): ALL_VS_ALL matrix, or CONTROL_VS_ALL
     *  (Spearman specimen: control X against every other dataset). */
    pairwiseDesign?: { type?: string; controlID?: { col?: { uid?: string; title?: string } } };
    /** Two-way ANOVA (seq963 RM specimen): factor labels + the
     *  repeated-measures correction block. */
    factorNames?: { colFactor?: string; rowFactor?: string; matchedFactor?: string };
    repeatedMeasures?: {
      method?: string;
      dfMethod?: string;
      assumeSphericity?: boolean;
      zeroRandomEffect?: string;
      useInitialValuesFromGLM?: boolean;
      removeNonPositiveRandomEffects?: boolean;
    };
    report?: { effectSizes?: boolean };
    postTests?: {
      type?: string;
      pairwiseTests?: {
        meansDesignType?: string;
        pairwiseDesign?: {
          type?: string;
          controlID?: { col?: { uid?: string; title?: string } };
          selectedPairIDList?: { first?: { col?: { uid?: string } }; second?: { col?: { uid?: string } } }[];
        };
        multipleComparisons?: {
          type?: string;
          statistical?: { test?: string; options?: { significanceLevel?: number } };
          fdr?: { test?: string; options?: { discoveryLevel?: number } };
          noCorrection?: { options?: { significanceLevel?: number } };
        };
      };
    };
    /** Seq 705: nonlinear confidence-tab choices. */
    confidence?: { ciMethod?: string; confidenceLevel?: number; calcCI?: boolean };
  };
}

// ── Column naming (same rules as the `.pzfx` importer, src/lib/pzfx.ts) ──

/** Summary subcolumns, by Prism dataFormat. `null` = raw replicates. */
const SUBCOLUMN_SUFFIXES: Record<string, string[] | null> = {
  y_replicates: null,
  y_single: [],
  y_sd_n: ["_MEAN", "_SD", "_N"],
  y_se_n: ["_MEAN", "_SEM", "_N"],
  y_cv_n: ["_MEAN", "_CV", "_N"],
  y_sd: ["_MEAN", "_SD"],
  y_se: ["_MEAN", "_SE"],
  y_cv: ["_MEAN", "_CV"],
  y_plus_minus: ["_MEAN", "_PLUSERROR", "_MINUSERROR"],
  y_high_low: ["_MEAN", "_PLUSERROR", "_MINUSERROR"],
};

/** Prism dataFormat → Titer summary format, for grouped import: the
 *  labels a summary table's subcolumns carry ("Mean"/"SD"/"N" …). Only
 *  summary formats are here — y_replicates / y_single have no summary
 *  format — and y_high_low is its own format (upper/lower limits): the
 *  writer emits y_high_low for it, never y_plus_minus (#675). */
const SUMMARY_FORMAT_BY_PRISM_DATAFORMAT: Record<string, SummaryFormat> = {
  y_sd_n: "mean-sd-n",
  y_se_n: "mean-sem-n",
  y_cv_n: "mean-cv-n",
  y_sd: "mean-sd",
  y_se: "mean-sem",
  y_cv: "mean-cv",
  y_plus_minus: "mean-plus-minus",
  y_high_low: "mean-upper-lower",
};

/** Prism nonlinear-regression equation name → Titer model. Only equations
 *  whose formula matches a Titer model exactly (checked against
 *  src/stats/xy/nonlinear-fit.ts modelSpec, not just the label):
 *  - "Sigmoidal, 4PL, X is concentration" is Titer sigmoidal-4pl-x.
 *  - "Sigmoidal, 4PL, X is log(concentration)" and the older
 *    "log(agonist)/log(inhibitor) vs. response -- Variable slope (four
 *    parameters)" are Titer sigmoidal-4pl-logx: Prism's
 *    Y=Bottom+(Top-Bottom)/(1+10^((LogEC50-X)*HillSlope)) is the same fit
 *    (LogIC50 vs LogEC50 is a name, not a different curve).
 *  - "One phase decay" is Titer one-phase-decay:
 *    Y=(Y0-Plateau)*exp(-K*X)+Plateau, terms Y0/Plateau/K.
 *  - "Line" is Titer line (lm y~x); "Second order polynomial (quadratic)"
 *    is Titer quadratic (lm y~x+I(x^2), terms B0/B1/B2).
 *  - The classic curves (v2, c0509ba) map by their Prism guide names, each
 *    checked against modelSpec's formula + terms, not just the label:
 *    "Gaussian" is Titer gaussian (Y=Amplitude*exp(-0.5*((X-Mean)/SD)^2),
 *    terms Amplitude/Mean/SD); "Boltzmann sigmoid" is Titer
 *    boltzmann-sigmoid (Y=Bottom+(Top-Bottom)/(1+exp((V50-X)/Slope)),
 *    terms Bottom/Top/V50/Slope); "Lorentzian" is Titer lorentzian
 *    (Y=Amplitude/(1+((X-Center)/Width)^2), terms Amplitude/Center/Width);
 *    "Sine wave" is Titer sine-wave (the nonzero-baseline form,
 *    Y=Amplitude*sin((2*pi*X/Wavelength)+PhaseShift)+Baseline, terms
 *    Amplitude/Wavelength/PhaseShift/Baseline); "Two phase decay" is Titer
 *    two-phase-decay (Y=Plateau+Span1*exp(-K1*X)+Span2*exp(-K2*X), terms
 *    Plateau/Span1/K1/Span2/K2 — Prism 8's classic "Two phase exponential
 *    decay"; Prism 10's built-in spells the spans SpanFast/SpanSlow, same
 *    curve family). Both spellings of the decay name map: the guide's page
 *    title is "Two phase decay" but a hyphenated "Two-phase decay" is also
 *    seen, and the importer keys on the name alone.
 *  Anything else is unsupported, never guessed. Equation names are trimmed
 *  before lookup — Prism writes at least one with a trailing space
 *  ("Second order polynomial (quadratic) "). */
const NONLINEAR_MODELS: Record<string, NonlinearModel> = {
  "Sigmoidal, 4PL, X is concentration": "sigmoidal-4pl-x",
  "Sigmoidal, 4PL, X is log(concentration)": "sigmoidal-4pl-logx",
  "log(agonist) vs. response -- Variable slope (four parameters)": "sigmoidal-4pl-logx",
  "log(inhibitor) vs. response -- Variable slope (four parameters)": "sigmoidal-4pl-logx",
  "One phase decay": "one-phase-decay",
  Line: "line",
  "Second order polynomial (quadratic)": "quadratic",
  Gaussian: "gaussian",
  "Boltzmann sigmoid": "boltzmann-sigmoid",
  Lorentzian: "lorentzian",
  "Sine wave": "sine-wave",
  "Two phase decay": "two-phase-decay",
  "Two-phase decay": "two-phase-decay",
  // 1.8 classic-curves completion (B6 names, verbatim from Prism 11.2.0's
  // Model tab): the rest of the Gaussian / Sine waves / Exponential
  // families. The cumulative Gaussian is listed under both Gaussian and
  // Lines in Prism's tree, with slightly different spellings ("Percents"
  // vs "Percentages", "Fraction" vs "Fractions") — all spellings map.
  "Sum of two Gaussians": "sum-of-two-gaussians",
  Lognormal: "lognormal",
  "Cumulative Gaussian -- Percents": "cumulative-gaussian-percent",
  "Cumulative Gaussian --  Percentages": "cumulative-gaussian-percent",
  "Cumulative Gaussian -- Fraction": "cumulative-gaussian-fraction",
  "Cumulative Gaussian -- Fractions": "cumulative-gaussian-fraction",
  "Cumulative Gaussian -- Counts": "cumulative-gaussian-counts",
  "Sum of two Lorentzians": "sum-of-two-lorentzians",
  "Lorentzian (Cauchy)": "lorentzian",
  "Standard sine wave": "standard-sine-wave",
  "Damped sine wave": "damped-sine-wave",
  "Sinc()": "sinc",
  "Sine wave with nonzero baseline": "sine-wave",
  "Three phase decay": "three-phase-decay",
  "Three-phase decay": "three-phase-decay",
  "Plateau followed by one phase association": "plateau-association",
  "Two phase association": "two-phase-association",
  "Two-phase association": "two-phase-association",
  "One phase association": "one-phase-association",
  "One-phase association": "one-phase-association",
  // 1.8 classic-curves completion (B6 §Lines, §Polynomial, §Growth):
  // verbatim Model-tab names. "Third order polynomial" carries a double
  // space in B6 (line 140) — both spellings map; the semilog log-Y line
  // likewise (B6 line 127, double space before "Y is log").
  "Straight line": "line",
  "Line through origin": "line-through-origin",
  "Horizontal line": "horizontal-line",
  "Semilog line -- X is log, Y is linear": "semilog-line",
  "Semilog line -- X is linear,  Y is log": "semilog-y-log",
  "Log-log line -- X and Y both log": "log-log-line",
  "Segmental linear regression": "segmental-linear",
  "Two intersecting lines. Fit the crossing point.": "segmental-linear",
  "First order polynomial (straight line)": "line",
  "Centered first order polynomial (straight line)": "centered-first",
  "Centered second order polynomial (quadratic)": "centered-second",
  "Third order polynomial  (cubic)": "cubic",
  "Third order polynomial (cubic)": "cubic",
  "Centered third order polynomial  (cubic)": "centered-third",
  "Centered third order polynomial (cubic)": "centered-third",
  "Fourth order polynomial": "quartic",
  "Centered fourth order polynomial": "centered-fourth",
  "Fifth order polynomial": "quintic",
  "Centered fifth order polynomial": "centered-fifth",
  "Sixth order polynomial": "sextic",
  "Centered sixth order polynomial": "centered-sixth",
  "Exponential growth with log(population)": "exponential-growth-log",
  // 1.8 classic-curves completion (B6 §Dose-response Stimulation/Inhibition):
  // verbatim Model-tab names. Stim #2/#6 and Inhib #2/#6 are the variable-
  // slope 4PLs, already mapped above as the sigmoidal-4pl forms.
  "[Agonist] vs. response (three parameters)": "agonist-3pl-x",
  "[Inhibitor] vs. response (three parameters)": "inhibitor-3pl-x",
  "log(agonist) vs. normalized response": "agonist-3pl-normalized-logx",
  "log(agonist) vs. normalized response -- Variable slope": "agonist-4pl-normalized-logx",
  "[Agonist] vs. normalized response": "agonist-3pl-normalized-x",
  "[Agonist] vs. normalized response -- Variable slope": "agonist-4pl-normalized-x",
  "log(inhibitor) vs. normalized response": "inhibitor-3pl-normalized-logx",
  "log(inhibitor) vs. normalized response -- Variable slope": "inhibitor-4pl-normalized-logx",
  "[Inhibitor] vs. normalized response": "inhibitor-3pl-normalized-x",
  "[Inhibitor] vs. normalized response -- Variable slope": "inhibitor-4pl-normalized-x",
  // 1.8 classic-curves completion (B6 §Dose-response Special, §Standard,
  // §Growth, §Linear quadratic, §Classic): verbatim Model-tab names.
  "Biphasic, X is concentration": "biphasic-x",
  "Biphasic, X is log(concentration)": "biphasic-logx",
  "Bell-shaped, X is concentration": "bell-shaped-x",
  "Bell-shaped, X is log(concentration)": "bell-shaped-logx",
  "Absolute IC50, X is concentration": "absolute-ic50-x",
  "Absolute IC50, X is log(concentration)": "absolute-ic50-logx",
  "Pade (1,1) approximant": "pade-11",
  "Power series: Y=A*X^B + C*X^D": "power-series",
  "Exponential plateau": "exponential-plateau",
  "Beta growth then decay": "beta-growth-decay",
  "Linear quadratic cell death (Y is fraction of cells surviving)": "lq-fraction-surviving",
  "Linear quadratic survival (Y is percentage)": "lq-percent-surviving",
  "Linear quadratic survival (Y is # alive cells)": "lq-count-alive",
  "Linear quadratic cell death (Y is fraction of dead cells)": "lq-fraction-dead",
  "Linear quadratic survival (Y is percentage cells dead)": "lq-percent-dead",
  "Linear quadratic survival (Y is # dead cells)": "lq-count-dead",
  // 1.8 classic-curves completion (B6 coverage sweep): verbatim Model-tab
  // names whose equation already ships as a single-curve model but had no
  // reader key — the pre-existing models were mapped only under the name
  // Prism writes in .prism files, which differs from the Model-tab name
  // (e.g. "Straight line" for "Line", "One phase decay" for "One phase
  // exponential decay"). Only names that are the same equation are added:
  // the separate-analysis models (binding saturation/kinetics, enzyme
  // inhibition, dose-response special) are NOT single-curve models and
  // stay out of this map. ("Line", "Gaussian" and "Lognormal" are already
  // keys above, unquoted — do not repeat them here.)
  "Semilog line": "semilog-line",
  "Hyperbola (X is concentration)": "hyperbola",
  "One site binding (hyperbola)": "hyperbola",
  "Asymmetric Sigmoidal, 5PL, X is log(concentration)": "asymmetric-5pl-logx",
  "Asymmetric Sigmoidal, 5PL, X is concentration": "asymmetric-5pl-x",
  "Asymmetric (five parameter), X is log(concentration)": "asymmetric-5pl-logx",
  "Asymmetric (five parameter), X is concentration": "asymmetric-5pl-x",
  "log(agonist) vs. response (three parameters)": "agonist-3pl-logx",
  "[Agonist] vs. response -- Variable slope (four parameters)": "sigmoidal-4pl-x",
  "log(inhibitor) vs. response (three parameters)": "inhibitor-3pl-logx",
  "[Inhibitor] vs. response -- Variable slope (four parameters)": "sigmoidal-4pl-x",
  "Gaussian distribution": "gaussian",
  "Boltzmann sigmoidal": "boltzmann-sigmoid",
  "Exponential growth equation": "exponential-growth",
  "Exponential (Malthusian) growth": "exponential-growth",
  "Exponential growth": "exponential-growth",
  "Gompertz growth": "gompertz-growth",
  "Logistic growth": "logistic-growth",
  "Plateau followed by one phase decay": "plateau-decay",
  "Michaelis-Menten": "michaelis-menten",
  "Allosteric sigmoidal": "allosteric-sigmoidal",
  "Substrate inhibition": "substrate-inhibition",
  "Sigmoidal dose-response": "agonist-3pl-logx",
  "Sigmoidal dose-response (variable slope)": "sigmoidal-4pl-logx",
  "One site competition": "inhibitor-3pl-logx",
  "Two site competition": "two-site-competition-logx",
  "One site - Fit logIC50": "inhibitor-3pl-logx",
  "Two sites - Fit logIC50": "two-site-competition-logx",
  "One site -- Homologous": "homologous-competition-logx",
  "One phase exponential decay": "one-phase-decay",
  "Two phase exponential decay": "two-phase-decay",
  "One phase exponential association": "one-phase-association",
  "Two phase exponential association": "two-phase-association",
  // B6 Classic #14: the first-order polynomial under its Classic-equations
  // name (the Second/Third/Fourth Order twins are keyed just below).
  "Polynomial: First Order (straight line)": "line",
  "Polynomial: Second Order (Y=A + B*X + C*X^2)": "quadratic",
  "Polynomial: Third Order (Y=A + B*X + C*X^2 + D*X^3)": "cubic",
  "Polynomial: Fourth Order (Y=A + B*X + C*X^2 + D*X^3 + E*X^4)": "quartic",
};

const genId = (type: string) => `${type}_${Math.random().toString(36).slice(2, 10)}`;

interface PrismSavedFitResults {
  content?: {
    models?: Record<string, {
      id?: { col?: PrismInputDataSet; model?: { name?: string } };
      value?: { status?: unknown };
    } | null>;
    modelComparison?: Record<string, {
      id?: { col?: PrismInputDataSet }[];
      value?: { fTest?: {
        status?: string;
        isRun?: boolean;
        preferredModelName?: string;
        summary?: { f?: number; dfNumerator?: number; dfDenominator?: number; pValue?: { value?: number } };
      } };
    } | null>;
  };
}

/** A saved estimate can come from an optimizer that stopped before a fit completed. */
export function archivedPrismFitProblem(status: unknown): string | undefined {
  if (status === "INTERRUPTED") return "was interrupted";
  if (status === "NOT_CONVERGED") return "failed to converge";
  return undefined;
}

function savedComparisonTable(results: PrismSavedFitResults | null): TableData | undefined {
  const statusLabels: Record<string, string> = {
    CALCULATED: "Calculated",
    SIMPLE_MODEL_FITS_BETTER: "Simpler model fits better",
    COMPLETED_VS_NOT_CONVERGED: "One model did not converge",
    NOT_CONVERGED_VS_NOT_CONVERGED: "Neither model converged",
  };
  const rows: TableData["rows"] = [];
  const numericCell = (value: unknown) =>
    typeof value === "number" && Number.isFinite(value) ? String(value) : null;
  for (const row of Object.values(results?.content?.modelComparison ?? {})) {
    const test = row?.value?.fTest;
    const left = row?.id?.[0]?.col;
    const right = row?.id?.[1]?.col;
    const uid = inputDatasetUid(left);
    if (!test || !uid || uid !== inputDatasetUid(right)) continue;
    const label = typeof left === "string" ? left : plainTitle(left?.title) || uid;
    const summary = test.isRun ? test.summary : undefined;
    const status = typeof test.status === "string" && Object.hasOwn(statusLabels, test.status)
      ? statusLabels[test.status]
      : test.isRun ? "Calculated" : "Unavailable";
    rows.push([
      label, numericCell(summary?.f), numericCell(summary?.dfNumerator), numericCell(summary?.dfDenominator),
      numericCell(summary?.pValue?.value), plainTitle(test.preferredModelName) || null, status,
    ]);
  }
  return rows.length ? {
    columns: ["Title", "F", "Numerator df", "Denominator df", "P value", "Preferred model", "Status"],
    rows,
  } : undefined;
}

/**
 * A Prism title as plain text. Usually a string — but Prism sometimes
 * writes a rich-text object `{ string, version, formatting }` (seen on
 * dataset and X titles in real files). Anything else is "" and the
 * caller's fallback applies. Never returns "[object Object]".
 * A title can also carry Prism's multi-line break — a carriage return
 * inside the string ("BACE-I \r& DOX", "Nonlin fit of 15-HEPE-d5\r A").
 * Titer labels are single-line, so the break becomes one space (see
 * cleanText); the title is never left with a bare \r in it.
 */
export function plainTitle(value: unknown): string {
  if (typeof value === "string") return cleanText(value);
  if (value !== null && typeof value === "object") {
    const s = (value as { string?: unknown }).string;
    if (typeof s === "string") return cleanText(s);
  }
  return "";
}

/**
 * Prism writes multi-line labels with a carriage return as the line break
 * — inside a quoted CSV field ("BACE-I \r& DOX") or in a JSON title
 * string — and sometimes with a lone newline. Titer labels and cell
 * values are single-line: the break becomes one space, with surrounding
 * whitespace collapsed ("BACE-I & DOX", "WT (3 weeks)"). A value that is
 * only whitespace (a lone break, spaces) becomes "" — the caller turns
 * that into an empty cell, never a stray space. A bare \r anywhere else
 * would be a CSV line-ending leak, and the verifier's C8 check confirms
 * none survives.
 */
const cleanText = (value: string): string => {
  const collapsed = value.replace(/\s*(\r\n|\r|\n)\s*/g, " ");
  return collapsed.trim() === "" ? "" : collapsed;
};

/**
 * A Prism multi-line text value (Info Sheet notes) as plain text: unwrap a
 * rich-text `{ string }` like plainTitle, but KEEP the line breaks — notes
 * are multi-line prose, and cleanText would collapse every break into a
 * space and destroy them on import (R2-60). Carriage returns become
 * newlines; nothing else is folded.
 */
const plainMultiline = (value: unknown): string => {
  const s =
    typeof value === "string"
      ? value
      : value !== null && typeof value === "object"
        ? (value as { string?: unknown }).string
        : undefined;
  return typeof s === "string" ? s.replace(/\r\n?/g, "\n") : "";
};

function prismUtcDate(year: number, month: number, day: number): number | null {
  const date = new Date(0);
  // setUTCFullYear preserves years 0000–0099 as written in the file.
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.getTime()
    : null;
}

/**
 * Parse a Prism date cell as UTC — one frame for every shape, so a
 * duration never depends on the machine's timezone. Prism writes naive
 * datetimes (no zone); reading them as UTC is the only reading that is
 * the same everywhere. The old code parsed ISO datetimes as local time
 * but date-only strings as UTC, so a 7-day span across a US DST change
 * came out 6.958 days under America/Los_Angeles.
 *
 * Shapes: ISO datetime ("2024-09-06 00:00:00", "2024-09-06T00:00:00",
 * optional seconds/fraction/trailing Z), date-only ("2024-09-06"), bare
 * year ("2024"), US "MM/DD/YYYY" ("12/17/2024"). A slash date whose
 * first component is over 12 can't be month-first, so it reads as
 * DD/MM ("13/02/2024" = 13 Feb); anything ambiguous stays month-first.
 * Anything else — including impossible dates like 2024-13-40 — is null.
 */
export function parsePrismDate(value: string | null): number | null {
  if (value === null || value === "") return null;
  const s = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?)?(?:[Zz])?$/.exec(s);
  if (iso) {
    const y = Number(iso[1]);
    const mo = Number(iso[2]);
    const d = Number(iso[3]);
    const h = iso[4] === undefined ? 0 : Number(iso[4]);
    const mi = iso[5] === undefined ? 0 : Number(iso[5]);
    const sec = iso[6] === undefined ? 0 : Number(iso[6]);
    if (h > 23 || mi > 59 || sec > 59) return null;
    const date = prismUtcDate(y, mo, d);
    if (date === null) return null;
    const ms = Number((iso[7] ?? "").slice(0, 3).padEnd(3, "0"));
    return date + ((h * 60 + mi) * 60 + sec) * 1000 + ms;
  }
  const yearOnly = /^(\d{4})$/.exec(s);
  if (yearOnly) return prismUtcDate(Number(yearOnly[1]), 1, 1);
  const slash = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (slash) {
    const a = Number(slash[1]);
    const b = Number(slash[2]);
    const y = Number(slash[3]);
    const [mo, d] = a > 12 ? [b, a] : [a, b];
    return prismUtcDate(y, mo, d);
  }
  return null;
}

/** Days between two Prism date cells, as Titer stores numbers (text). */
export function daysBetween(start: string | null, end: string | null): string | null {
  const a = parsePrismDate(start);
  const b = parsePrismDate(end);
  if (a === null || b === null) return null;
  const days = (b - a) / 86_400_000;
  return Number.isInteger(days) ? String(days) : String(Number(days.toFixed(6)));
}

/**
 * Number text → Titer text. Which rule applies is decided once per file
 * (see the thousands-mode pre-pass in convertPrism): decimal mode reads
 * a single comma as a decimal point (`1,5` → `1.5`, including scientific
 * notation: `4,096e+007` → `4.096e+007`); thousands mode
 * strips commas from grouped numbers (`1,234,567` → `1234567`) and
 * leaves anything else — including a lone comma decimal like `45,5` —
 * as typed text, because in a thousands-locale file that comma is not a
 * decimal point the file means.
 */
const normalizeNumber = (value: string | null, thousandsMode = false): string | null => {
  if (value === null) return null;
  if (thousandsMode) {
    return /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?([eE][+-]?\d+)?$/.test(value) ? value.replace(/,/g, "") : value;
  }
  return /^[+-]?\d+,\d+([eE][+-]?\d+)?$/.test(value) ? value.replace(",", ".") : value;
};

export function subcolumnNames(title: string, dataFormat: string, count: number): string[] {
  const base = title === "" ? "Y" : title;
  if (count === 1) return [base];
  const suffixes = SUBCOLUMN_SUFFIXES[dataFormat];
  if (suffixes && suffixes.length === count) return suffixes.map((s) => `${base}${s}`);
  if (suffixes === null) return Array.from({ length: count }, (_, i) => `${base}_${i + 1}`);
  return Array.from({ length: count }, (_, i) => `${base}_${i + 1}`);
}

/**
 * Whether a Prism dataFormat names summary subcolumns for a dataset this
 * wide — its suffix list exists and is exactly `count` long. `y_replicates`
 * (null) and `y_single` ([]) never fit a multi-column dataset; a summary
 * format fits only its own width.
 */
const summaryFits = (dataFormat: string, count: number): boolean => {
  const suffixes = SUBCOLUMN_SUFFIXES[dataFormat];
  return suffixes !== undefined && suffixes !== null && suffixes.length === count;
};

const isSummaryFormat = (dataFormat: string) => {
  const s = SUBCOLUMN_SUFFIXES[dataFormat];
  return s !== undefined && s !== null && s.length > 0;
};

/**
 * BUG-9 precedence, as a pure function for the graph-regen planner: the
 * table-level dataFormat wins when it describes this dataset (its suffix
 * list matches the subcolumn count) — real Prism files store the specific
 * statistic there: a y_cv_n table whose datasets say y_sd_n still means
 * MEAN/CV/N, not MEAN/SD/N. When the table format doesn't fit, the
 * dataset's own format carries the meaning. Anything else falls back to
 * the table's format. Mirrors the naming precedence in `convertPrism`.
 */
export function resolveDataFormat(tableDataFormat: string, datasetFormat: string, subcolumnCount: number): string {
  if (summaryFits(tableDataFormat, subcolumnCount)) return tableDataFormat;
  if (summaryFits(datasetFormat, subcolumnCount)) return datasetFormat;
  return tableDataFormat;
}

// ── The converter ────────────────────────────────────────────────────────

/** Ceiling for a .prism content.json declaration used to size the import:
 *  rows padded for a short CSV, columns inferred for an unknown dataset —
 *  the tabular importer's MAX_IMPORT_ROWS ceiling, applied here too. A 1e9
 *  declaration would otherwise pad a billion empty rows or infer a
 *  billion columns (R2-60). */
const MAX_PRISM_DECLARED = 50_000;

/** A content.json row/column declaration, validated: a finite number >= 0,
 *  capped at MAX_PRISM_DECLARED — anything else is undefined, and the
 *  caller warns and ignores the declaration (R2-60). */
const cappedDeclaredCount = (value: unknown): number | undefined => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  return Math.min(Math.floor(value), MAX_PRISM_DECLARED);
};

/** Load a `.prism` ZIP, or throw the plain-language refusal `convertPrism`
 *  throws. Exported so the graph-regen planner can share the one JSZip
 *  instance `convertPrism` already opened — the source is never unzipped
 *  twice. */
/** The largest decompressed size one ZIP entry may reach on import. A
 *  crafted .prism entry can decompress to gigabytes from a few KB
 *  compressed; reading it whole would OOM the webview mid-import. The cap
 *  is enforced by streaming (`readZipEntryTextCapped` in zip-capped.ts):
 *  the declared size is only a fast path — the stream refuses the moment
 *  the running decompressed byte count passes the cap, so a forged header
 *  cannot drive unbounded decompression (F3, seq 689). Mirrors
 *  `MAX_ZIP_ENTRY_BYTES` in tabular-import.ts (the .xlsx reader) — the
 *  converter shares this file standalone, so the cap lives in both. */
export const MAX_PRISM_ZIP_ENTRY_BYTES = 256 * 1024 * 1024;

/** One ZIP part as text, or null when absent. Throws when the entry's
 *  declared (or actual, streamed) decompressed size passes `maxBytes`
 *  (default MAX_PRISM_ZIP_ENTRY_BYTES). Exported for the graph-regen
 *  planner, which reads sidecar JSON from the same ZIP. The `maxBytes`
 *  parameter exists for the tests, so a zip bomb can be proved refused
 *  without a 256 MiB fixture. */
export async function readZipTextCapped(
  zip: JSZip,
  path: string,
  maxBytes: number = MAX_PRISM_ZIP_ENTRY_BYTES,
): Promise<string | null> {
  try {
    return await readZipEntryTextCapped(zip, path, maxBytes);
  } catch (err) {
    if (err instanceof ZipEntryTooLargeError)
      throw new Error(
        `This file holds a part (“${path}”) that expands past ${Math.round(maxBytes / (1024 * 1024))} MB — refusing to read it.`,
      );
    throw err;
  }
}

export async function loadPrismZip(data: Uint8Array, sourceName: string): Promise<JSZip> {
  try {
    return await JSZip.loadAsync(data);
  } catch {
    throw new Error(
      `“${sourceName}” isn't a Prism 10 .prism file — it isn't a ZIP archive. ` +
        `A .prism file is a ZIP holding JSON and CSV files.`,
    );
  }
}

export async function convertPrism(
  data: Uint8Array,
  sourceName: string,
  preloadedZip?: JSZip,
): Promise<ConvertResult> {
  const issues: ConvertIssue[] = [];
  const zip = preloadedZip ?? (await loadPrismZip(data, sourceName));
  const readText = (path: string): Promise<string | null> => readZipTextCapped(zip, path);
  const readJson = async <T>(path: string): Promise<T | null> => {
    const text = await readText(path);
    if (text === null) return null;
    try {
      return JSON.parse(text) as T;
    } catch {
      issues.push({ severity: "warning", message: `“${path}” isn't valid JSON; it was left out.` });
      return null;
    }
  };

  const docText = await readText("document.json");
  if (docText === null) {
    throw new Error(
      `“${sourceName}” isn't a Prism 10 .prism file — document.json is missing. ` +
        `A .prism file is a ZIP with document.json at its top level.`,
    );
  }
  let doc: PrismDocument;
  try {
    doc = JSON.parse(docText) as PrismDocument;
  } catch {
    throw new Error(`“${sourceName}” has a document.json that isn't valid JSON — the file may be corrupt.`);
  }
  // document.json is file data: a null document, or a list where an object
  // belongs, must refuse cleanly — never throw an uncaught TypeError
  // mid-import (R2-60).
  if (doc === null || typeof doc !== "object" || Array.isArray(doc)) {
    throw new Error(
      `“${sourceName}” has a document.json that isn't a Prism document — it holds ${Array.isArray(doc) ? "a list" : doc === null ? "null" : typeof doc}, not an object. The file may be corrupt.`,
    );
  }
  const sheets = doc.sheets ?? {};
  const titles = doc.sheetAttributesMap ?? {};
  // A sheet list that isn't a list is left out with a warning; non-string
  // entries are dropped (a sheet uid is a string). Every loop below reads
  // these lists, never the raw document, so a malformed document.json
  // can't throw mid-import (R2-60).
  const sheetUids = (value: unknown, key: string): string[] => {
    if (value === undefined) return [];
    if (!Array.isArray(value)) {
      issues.push({
        severity: "warning",
        message: `document.json lists “${key}” as a ${typeof value}, not a list of sheets; it was left out.`,
      });
      return [];
    }
    return value.filter((v): v is string => typeof v === "string");
  };
  const dataSheets = sheetUids(sheets.data, "data");
  const graphSheets = sheetUids(sheets.graphs, "graphs");
  const layoutSheets = sheetUids(sheets.layouts, "layouts");
  const analysisSheets = sheetUids(sheets.analyses, "analyses");
  const infoSheets = sheetUids(sheets.info, "info");
  const analysisByUid = new Map<string, PrismAnalysisSheet | null>();
  const listedData = new Set(dataSheets.map((uid) => uid.toUpperCase()));
  const fitInputViews = new Set<string>();
  for (const uid of analysisSheets) {
    const sheet = await readJson<PrismAnalysisSheet>(`analyses/${uid}/sheet.json`);
    analysisByUid.set(uid, sheet);
    if (sheet?.analysisClass !== "NONLINEAR_REGRESSION" && sheet?.analysisClass !== "SIMPLE_LINEAR_REGRESSION") continue;
    const input = sheet.inputSheets?.[0]?.uid;
    if (typeof input === "string" && !listedData.has(input.toUpperCase())) fitInputViews.add(input);
  }
  // Prism stores a Transform output as an analysis view with its own
  // table and CSV. Import only views explicitly linked to downstream fits,
  // and use the saved output as a data snapshot.
  const transformViews = new Map<string, PrismDataSheet>();
  for (const [uid, sheet] of analysisByUid) {
    if (fitInputViews.size === 0) break;
    if (sheet?.analysisClass !== "TRNSFORM" || !Array.isArray(sheet.resultSheets)) continue;
    for (const result of sheet.resultSheets) {
      if (typeof result?.uid !== "string") continue;
      const view = await readJson<PrismAnalysisView>(`analyses/${uid}/result_sheets/${result.uid}.json`);
      const input = view?.dataSheet;
      if (typeof input !== "string" || !fitInputViews.has(input) || transformViews.has(input)) continue;
      const output = await readJson<PrismDataSheet>(`data/sheets/${input}/sheet.json`);
      if (!output) continue;
      const table = output.table;
      if (
        table?.["@class"] === "XYDataTable" && table.format === "view" &&
        typeof table.uid === "string" && typeof table.xDataSet === "string" &&
        zip.file(`data/tables/${table.uid}/data.csv`)
      ) {
        transformViews.set(input, output);
      }
    }
  }
  const titleOf = (uid: string, fallback: string) => {
    const t = plainTitle(titles[uid]?.title);
    return t !== "" ? t : fallback;
  };

  const nodes: Record<string, ProjectNode> = {};
  const rootOrder: string[] = [];
  const childOrder: Record<string, string[]> = {};
  const tableNodeBySheet = new Map<string, string>();
  // The regen planner's index (see PrismIndex): filled alongside the nodes.
  const prismIndex: PrismIndex = {
    tables: [],
    analysisNodeByDatasetUid: {},
    analysisNodeByLineDatasetUid: {},
    ambiguousLineDatasetUids: [],
    multiFitDatasetUids: [],
  };
  const nonlinearNodesBySheetUid: Record<string, string[]> = Object.create(null);
  prismIndex.nonlinearNodesBySheetUid = nonlinearNodesBySheetUid;
  const alternateNonlinearNodesBySheetUid: Record<string, string[]> = Object.create(null);
  prismIndex.alternateNonlinearNodesBySheetUid = alternateNonlinearNodesBySheetUid;
  // Input dataset uids fitted by more than one imported analysis (the
  // shared dataset-to-analysis map keeps only the last writer); folded
  // into prismIndex.multiFitDatasetUids at the end of the import.
  const multiFitDatasetUids = new Set<string>();
  // Fitted-line dataset uids claimed by more than one analysis; folded
  // into prismIndex.ambiguousLineDatasetUids at the end of the import.
  const ambiguousLineDatasetUids = new Set<string>();
  // Link an analysis's derived line datasets to its imported node(s)
  // through the result sheet/table metadata (TITER-590 follow-up): each
  // result sheet names the data sheet holding that result's datasets,
  // and the "Line" sheet's data sheet holds the fitted line dataset(s).
  // Only an analysis that yielded exactly one imported node gets its
  // line datasets mapped — with several nodes the line-to-node order
  // inside one result table is unverified, so those lines stay
  // unmapped and the planner falls back to the raw-dataset link (or
  // reports ambiguous when that dataset was fitted more than once).
  // A line dataset claimed by a second analysis is ambiguous: it is
  // removed from the map and recorded, never silently re-pointed.
  const linkAnalysisResultDatasets = async (
    sheet: PrismAnalysisSheet,
    analysisUid: string,
    nodeIds: string[],
  ): Promise<void> => {
    if (nodeIds.length === 0) return;
    // Sweep 171: resultSheets is file data — a non-array (or null
    // entries) crashed the import; mirror the Transform guard above.
    const resultSheets = Array.isArray(sheet?.resultSheets) ? sheet.resultSheets : [];
    for (const result of resultSheets) {
      if (typeof result?.uid !== "string") continue;
      const view = await readJson<PrismAnalysisView>(
        `analyses/${analysisUid}/result_sheets/${result.uid}.json`,
      );
      if (typeof view?.dataSheet !== "string") continue;
      const dataSheet = await readJson<PrismDataSheet>(`data/sheets/${view.dataSheet}/sheet.json`);
      const lineUids = Array.isArray(dataSheet?.table?.dataSets)
        ? dataSheet.table.dataSets.filter((u): u is string => typeof u === "string")
        : [];
      if (nodeIds.length !== 1) continue;
      const owner = nodeIds[0];
      for (const lineUid of lineUids) {
        const existing = prismIndex.analysisNodeByLineDatasetUid[lineUid];
        if (existing !== undefined && existing !== owner) {
          delete prismIndex.analysisNodeByLineDatasetUid[lineUid];
          ambiguousLineDatasetUids.add(lineUid);
          continue;
        }
        prismIndex.analysisNodeByLineDatasetUid[lineUid] = owner;
      }
    }
  };
  // Lane D: record an imported ROC analysis's "ROC curve" result
  // datasets for the regen planner (see PrismIndex). Same result-sheet
  // walk as the fitted-line linker, restricted to the graphed ROC
  // curve view so no other result dataset can be mistaken for it.
  const rocGraphByResultDatasetUid: Record<string, { tableNodeId: string; analysisNodeId: string }> =
    Object.create(null);
  prismIndex.rocGraphByResultDatasetUid = rocGraphByResultDatasetUid;
  const ambiguousRocResultUids = new Set<string>();
  const linkRocResultDatasets = async (
    sheet: PrismAnalysisSheet,
    analysisUid: string,
    tableNodeId: string,
    analysisNodeId: string,
  ): Promise<void> => {
    // Sweep 171: same malformed-resultSheets guard as the fitted-line
    // linker; graphId must be a real non-negative number (NaN, a
    // string or a boolean is not a graphed ROC curve view).
    for (const result of Array.isArray(sheet?.resultSheets) ? sheet.resultSheets : []) {
      if (typeof result?.uid !== "string") continue;
      const view = await readJson<PrismAnalysisView>(
        `analyses/${analysisUid}/result_sheets/${result.uid}.json`,
      );
      if (
        typeof view?.dataSheet !== "string" ||
        view.name !== "ROC curve" ||
        typeof view.graphId !== "number" ||
        !(view.graphId >= 0)
      )
        continue;
      const dataSheet = await readJson<PrismDataSheet>(`data/sheets/${view.dataSheet}/sheet.json`);
      const uids = Array.isArray(dataSheet?.table?.dataSets)
        ? dataSheet.table.dataSets.filter((u): u is string => typeof u === "string")
        : [];
      for (const uid of uids) {
        const existing = rocGraphByResultDatasetUid[uid];
        if (existing && existing.analysisNodeId !== analysisNodeId) {
          delete rocGraphByResultDatasetUid[uid];
          ambiguousRocResultUids.add(uid);
          continue;
        }
        if (!ambiguousRocResultUids.has(uid)) {
          rocGraphByResultDatasetUid[uid] = { tableNodeId, analysisNodeId };
        }
      }
    }
  };
  // Lane A: record an imported analysis's graphed result-view
  // datasets for the regen planner (see PrismIndex). Same result-sheet
  // walk as the ROC linker, restricted to the views Titer can rebuild
  // as a graph on the source table, linked to the analysis — drawn
  // from the imported table + recomputed analysis, never Prism's
  // derived values. "Survival proportions" carries graphId -1 in the
  // specimens (it is plotted on the data graph, not a graph of its
  // own), so it is whitelisted by name; every other view must also
  // carry a real non-negative graphId.
  const RESULT_GRAPH_VIEWS = new Set([
    "Estimation Plot",
    "Actual vs Predicted plot",
    "Residual plot",
    "Parameter covariance",
    "Pearson r",
    "Spearman r",
    "XY data",
    "Survival proportions",
  ]);
  const resultGraphByDatasetUid: Record<
    string,
    { tableNodeId: string; analysisNodeId: string; viewName: string }
  > = Object.create(null);
  prismIndex.resultGraphByDatasetUid = resultGraphByDatasetUid;
  const ambiguousResultGraphUids = new Set<string>();
  const linkResultGraphDatasets = async (
    sheet: PrismAnalysisSheet,
    analysisUid: string,
    tableNodeId: string,
    analysisNodeId: string,
  ): Promise<void> => {
    for (const result of Array.isArray(sheet?.resultSheets) ? sheet.resultSheets : []) {
      if (typeof result?.uid !== "string") continue;
      const view = await readJson<PrismAnalysisView>(
        `analyses/${analysisUid}/result_sheets/${result.uid}.json`,
      );
      if (
        typeof view?.dataSheet !== "string" ||
        typeof view.name !== "string" ||
        !RESULT_GRAPH_VIEWS.has(view.name) ||
        (view.name !== "Survival proportions" &&
          (typeof view.graphId !== "number" || !(view.graphId >= 0)))
      )
        continue;
      const dataSheet = await readJson<PrismDataSheet>(`data/sheets/${view.dataSheet}/sheet.json`);
      const uids = Array.isArray(dataSheet?.table?.dataSets)
        ? dataSheet.table.dataSets.filter((u): u is string => typeof u === "string")
        : [];
      for (const uid of uids) {
        const existing = resultGraphByDatasetUid[uid];
        if (
          existing &&
          (existing.analysisNodeId !== analysisNodeId || existing.viewName !== view.name)
        ) {
          delete resultGraphByDatasetUid[uid];
          ambiguousResultGraphUids.add(uid);
          continue;
        }
        if (!ambiguousResultGraphUids.has(uid)) {
          resultGraphByDatasetUid[uid] = { tableNodeId, analysisNodeId, viewName: view.name };
        }
      }
    }
  };
  const report: ConvertReport = {
    source: sourceName,
    prismVersion: doc.createdBy?.version ?? "unknown",
    formatVersion: doc.formatVersion ?? "unknown",
    tables: [],
    analyses: [],
    analysesUnsupported: [],
    graphsNotTransferred: graphSheets.length,
    layoutsNotTransferred: layoutSheets.length,
    // Name each untransferred sheet by its map title (real Prism files
    // carry every sheet's title in sheetAttributesMap), falling back to
    // a uid label when a sheet has no recorded title.
    graphNamesNotTransferred: graphSheets.map((uid) => {
      const t = titleOf(uid, "");
      return t !== "" ? t : `graph sheet ${uid}`;
    }),
    layoutNamesNotTransferred: layoutSheets.map((uid) => {
      const t = titleOf(uid, "");
      return t !== "" ? t : `layout sheet ${uid}`;
    }),
    infoSheets: infoSheets.length,
    infoSheetNames: [],
    orphanSheetsIgnored: 0,
    unreferencedTablesIgnored: 0,
    issues,
  };

  // ── File-level comma rule (m6) ──
  // Prism records no locale, so the file's own values decide: if any
  // data.csv cell holds a number with two or more comma digit-groups
  // ("1,234,567"), commas are thousands separators file-wide and are
  // stripped; otherwise a single comma is a decimal separator ("45,5"
  // → "45.5"). The scan runs on PARSED cells — raw CSV text can't tell
  // a field separator from a thousands separator ("0,100,100" as text
  // is three cells, not one number).
  let thousandsMode = false;
  let thousandsExample = "";
  for (const path of Object.keys(zip.files)) {
    if (!/^data\/tables\/[^/]+\/data\.csv$/.test(path)) continue;
    const rows = parseCsv((await readZipTextCapped(zip, path)) ?? "");
    for (const row of rows) {
      for (const cell of row) {
        if (/^[+-]?\d{1,3}(,\d{3}){2,}(\.\d+)?([eE][+-]?\d+)?$/.test(cell)) {
          thousandsMode = true;
          thousandsExample = cell;
          break;
        }
      }
      if (thousandsMode) break;
    }
    if (thousandsMode) break;
  }
  if (thousandsMode) {
    issues.push({
      severity: "warning",
      message: `Commas look like thousands separators in this file (e.g. “${thousandsExample}”), so commas were stripped from numbers rather than read as decimal points.`,
    });
  }

  // ── Data tables ──
  for (const sheetUid of [...dataSheets, ...transformViews.keys()]) {
    const snapshot = transformViews.get(sheetUid);
    const sheet = snapshot ?? await readJson<PrismDataSheet>(`data/sheets/${sheetUid}/sheet.json`);
    if (!sheet || !sheet.table?.uid) {
      issues.push({ severity: "warning", message: `Data sheet “${sheetUid}” has no table; it was left out.` });
      continue;
    }
    const table = sheet.table;
    const name = plainTitle(sheet.title) || titleOf(sheetUid, "Imported table");
    const displayName = `“${name}”`;
    const tableUid = table.uid as string;

    const content = await readJson<{ numberOfColumns?: number; numberOfRows?: number }>(
      `data/tables/${tableUid}/content.json`,
    );
    // A declared row/column count is file data, never trusted blindly: a
    // non-finite or negative count is ignored, and an over-large one is
    // capped — a 1e9 declaration would otherwise pad a billion empty rows,
    // and Infinity would loop forever (R2-60).
    const numberOfRows = cappedDeclaredCount(content?.numberOfRows);
    if (numberOfRows === undefined && content?.numberOfRows !== undefined) {
      issues.push({
        severity: "warning",
        message: `${displayName}: content.json declares numberOfRows as ${String(content.numberOfRows)} — not a usable count, so the declaration was ignored.`,
      });
    } else if (typeof content?.numberOfRows === "number" && content.numberOfRows > MAX_PRISM_DECLARED) {
      issues.push({
        severity: "warning",
        message: `${displayName}: content.json declares numberOfRows as ${content.numberOfRows}, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling — it was clamped to ${MAX_PRISM_DECLARED.toLocaleString()}.`,
      });
    }
    const numberOfColumns = cappedDeclaredCount(content?.numberOfColumns);
    if (numberOfColumns === undefined && content?.numberOfColumns !== undefined) {
      issues.push({
        severity: "warning",
        message: `${displayName}: content.json declares numberOfColumns as ${String(content.numberOfColumns)} — not a usable count, so the declaration was ignored.`,
      });
    } else if (typeof content?.numberOfColumns === "number" && content.numberOfColumns > MAX_PRISM_DECLARED) {
      issues.push({
        severity: "warning",
        message: `${displayName}: content.json declares numberOfColumns as ${content.numberOfColumns}, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling — it was clamped to ${MAX_PRISM_DECLARED.toLocaleString()}.`,
      });
    }
    const csvText = await readText(`data/tables/${tableUid}/data.csv`);
    if (csvText === null) {
      issues.push({ severity: "warning", message: `${displayName} has no data.csv; it was left out.` });
      continue;
    }
    let csv = parseCsv(csvText);
    if (numberOfRows !== undefined) {
      if (csv.length > numberOfRows) csv = csv.slice(0, numberOfRows);
      // A CSV shorter than the declared rows is padded with empty rows
      // (kept behaviour) — but say so, instead of inventing rows silently.
      if (csv.length < numberOfRows) {
        issues.push({
          severity: "warning",
          message: `${displayName}: the file holds ${csv.length} rows but content.json declares ${numberOfRows}; the missing rows were left empty.`,
        });
      }
      while (csv.length < numberOfRows) csv.push([]);
    }

    const format = snapshot ? "xy" : table.format ?? "";
    const dataFormat = table.dataFormat ?? "";
    const setUids = Array.isArray(table.dataSets)
      ? table.dataSets.filter((u): u is string => typeof u === "string")
      : [];
    // replicatesCount is file data, never trusted blindly (see
    // sanitizedReplicatesCount): an unusable count is ignored — a
    // dataset that needed it becomes unknown (inferred or refused
    // below), never a negative/fractional/huge skip or group width.
    const replicatesCount = sanitizedReplicatesCount(table.replicatesCount);
    if (replicatesCount === undefined && table.replicatesCount !== undefined) {
      issues.push({
        severity: "warning",
        message: `${displayName}: the table's replicatesCount is ${String(table.replicatesCount)} — not a usable count (a whole number from 0 to ${MAX_PRISM_DECLARED.toLocaleString()}), so it was ignored.`,
      });
    }
    // ── Layout: resolve every dataset's subcolumn count BEFORE reading
    // any values (B1/B2/B3). A count is known from the dataset JSON
    // (replicates / replicate ranges / table replicatesCount); a missing
    // dataset is skipped by the table's replicatesCount (y_replicates)
    // or its dataFormat's fixed shape; anything still unknown is
    // inferred from content.json's numberOfColumns when it is the ONLY
    // unknown. Two or more unknowns, or an inference that doesn't fit
    // the declared width, refuses the table — never silently shift.
    // Absent declaration: the widest CSV row is the width on offer for
    // inferring an unknown count — the first row alone would refuse a
    // ragged file whose later rows carry the second column (CodeRabbit
    // #347). It is NOT a declaration, though: a fully known layout wider
    // than the CSV (trailing empty subcolumns omitted from every row)
    // imports null-padded, refused only past the import ceiling
    // (sweep 136).
    const declaredCols =
      numberOfColumns ?? csv.reduce((w, row) => Math.max(w, row.length), 0);
    // The CSV's first column holds row titles only when the table has a
    // row-titles dataset. Never assume it from the format: column tables
    // usually have none, and XY tables sometimes have one (empty titles).
    const hasTitleCol = table.rowTitlesDataSet != null;
    const titleCols = hasTitleCol ? 1 : 0;

    const xSet = table.xDataSet ? await readJson<PrismDataSet>(`data/sets/${table.xDataSet}.json`) : null;
    const setJsons: (PrismDataSet | null)[] = [];
    for (const setUid of setUids) {
      setJsons.push(await readJson<PrismDataSet>(`data/sets/${setUid}.json`));
    }
    if (setJsons.every((s) => s === null)) {
      issues.push({ severity: "warning", message: `${displayName} holds no data columns. It was left out.` });
      continue;
    }
    // A present dataset's count is known unless its replicate ranges are
    // malformed — then it is unknown, never 0.
    const knownCount = (set: PrismDataSet): number | null => {
      if (replicateRangeProblems(set).length > 0) return null;
      // A present dataset with no replicates/ranges of its own takes the
      // table's replicatesCount; an unusable one (warned above) makes
      // its count unknown, never the raw negative/fractional/huge value.
      if (
        !Array.isArray(set.replicates) &&
        !Array.isArray(set["replicate ranges"]) &&
        table.replicatesCount !== undefined &&
        replicatesCount === undefined
      )
        return null;
      return replicateCount(set, table);
    };
    // A missing dataset's skip count, when the table itself determines it.
    const missingCount = (): number | null => {
      if (dataFormat === "y_replicates" && replicatesCount !== undefined) {
        return replicatesCount;
      }
      return DATAFORMAT_SUBCOLUMNS[dataFormat] ?? null;
    };

    let xTitle: string | null = null;
    let xCount: number | null = 0;
    let xFormat = "";
    // An XY table's date/elapsed X format, when the file carries one (seq 332).
    let xDateFormat: XColumnFormat | undefined;
    let xDateConversion: XConversion | undefined;
    if (table.xDataSet) {
      if (xSet) {
        const t = plainTitle(xSet.title);
        xTitle = t !== "" ? t : "X";
        xCount = knownCount(xSet);
        xFormat = xSet.format ?? "";
      } else {
        // A missing X is always unknown: its count comes only from the
        // dims inference below, never from a 1-column guess.
        xTitle = "X";
        xCount = null;
      }
    }
    const counts: (number | null)[] = setJsons.map((s) => (s === null ? missingCount() : knownCount(s)));
    const knownSum = titleCols + (xCount ?? 0) + counts.reduce<number>((n, c) => n + (c ?? 0), 0);
    const unknownCount = (xCount === null ? 1 : 0) + counts.filter((c) => c === null).length;
    if (unknownCount >= 2) {
      issues.push({
        severity: "warning",
        message: `${displayName}: ${unknownCount} datasets have unknown column counts (missing JSON or malformed replicate ranges), so the table can't be laid out without guessing; it was left out.`,
      });
      continue;
    }
    // How the width an unknown count is inferred from is named: a real
    // declaration, or (absent one) the CSV's widest row — never claim a
    // declaration the file didn't make.
    const widthSource =
      numberOfColumns !== undefined
        ? `the file's ${declaredCols} declared columns`
        : `the CSV's ${declaredCols}-column width`;
    if (unknownCount === 1) {
      const inferred = declaredCols - knownSum;
      if (inferred < 0) {
        // The known counts already pass the width on offer, so the one
        // unknown count can't be inferred from it — refuse, naming what
        // actually bounds it (a declaration, a clamped declaration, or
        // the CSV width), never a declaration that wasn't made.
        issues.push({
          severity: "warning",
          message:
            numberOfColumns === undefined
              ? `${displayName}: the known datasets already span ${knownSum} columns, wider than the CSV's ${declaredCols}-column width, so the unknown dataset's column count can't be inferred; the table was left out rather than guessing.`
              : typeof content?.numberOfColumns === "number" && content.numberOfColumns > MAX_PRISM_DECLARED
                ? `${displayName}: the known datasets already span ${knownSum} columns but the file declares ${content.numberOfColumns}, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling (clamped to ${MAX_PRISM_DECLARED.toLocaleString()}); the table was left out rather than guessing.`
                : `${displayName}: the known datasets already span ${knownSum} columns but the file declares only ${declaredCols}; the table was left out rather than guessing.`,
        });
        continue;
      }
      if (knownSum + inferred > MAX_PRISM_DECLARED) {
        // Absent a declaration the CSV's widest row is the width on
        // offer, and a crafted 50,001-field row would infer that many
        // columns for one unknown dataset — the ceiling applies to
        // inferred widths too, not only declared/known ones
        // (CodeRabbit #359).
        issues.push({
          severity: "warning",
          message: `${displayName}: inferring the unknown dataset's column count from ${widthSource} would span ${knownSum + inferred} columns, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling; the table was left out rather than guessing.`,
        });
        continue;
      }
      if (xCount === null) {
        xCount = inferred;
        issues.push({
          severity: "warning",
          message:
            inferred === 0
              ? `${displayName}: the X dataset “${table.xDataSet}” is missing; it spans no columns, so the table has no X column.`
              : `${displayName}: the X dataset “${table.xDataSet}” is missing; ${inferred} column(s) were read as X (inferred from ${widthSource}).`,
        });
      } else {
        const idx = counts.indexOf(null);
        counts[idx] = inferred;
        if (setJsons[idx] === null) {
          issues.push({
            severity: "warning",
            message:
              inferred === 0
                ? `${displayName}: dataset “${setUids[idx]}” is missing; it spans no columns, so nothing was skipped.`
                : `${displayName}: dataset “${setUids[idx]}” is missing; its ${inferred} column(s) were skipped (inferred from ${widthSource}).`,
          });
        } else {
          const problems = replicateRangeProblems(setJsons[idx] as PrismDataSet);
          issues.push({
            severity: "warning",
            message: `${displayName}: dataset “${setUids[idx]}” has malformed replicate ranges (${problems.join("; ")}); its column count was inferred from ${widthSource} (${inferred} column(s)).`,
          });
        }
      }
    } else {
      // No unknowns: warn about each missing dataset whose skip count
      // the table itself determined, so the skip is visible.
      setUids.forEach((uid, i) => {
        if (setJsons[i] !== null) return;
        const c = counts[i] as number;
        issues.push({
          severity: "warning",
          message: `${displayName}: dataset “${uid}” is missing; its ${c} column(s) were skipped (${dataFormat === "y_replicates" && replicatesCount !== undefined ? "the table's replicatesCount" : `the table's ${dataFormat} shape`}).`,
        });
      });
    }
    if (
      unknownCount === 0 &&
      ((numberOfColumns !== undefined && knownSum > declaredCols) || knownSum > MAX_PRISM_DECLARED)
    ) {
      // Every count is "known", yet they span more columns than the file
      // declares — the inferred-count branch above refuses this same shape
      // (inferred < 0), but with no unknowns nothing checked it: the
      // emission loops fabricated null columns past the CSV (and, for a
      // huge declared count, walked them for a very long time). With NO
      // declaration the CSV width is not a bound — trailing empty
      // subcolumns are omitted from every row, and csvCol null-pads past
      // the end — so only the import ceiling refuses there (sweep 136).
      issues.push({
        severity: "warning",
        message:
          numberOfColumns === undefined
            ? `${displayName}: the known datasets already span ${knownSum} columns, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling; the table was left out rather than guessing.`
            : typeof content?.numberOfColumns === "number" && content.numberOfColumns > MAX_PRISM_DECLARED
              ? `${displayName}: the known datasets already span ${knownSum} columns but the file declares ${content.numberOfColumns}, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling (clamped to ${MAX_PRISM_DECLARED.toLocaleString()}); the table was left out rather than guessing.`
              : `${displayName}: the known datasets already span ${knownSum} columns but the file declares only ${declaredCols}; the table was left out rather than guessing.`,
      });
      continue;
    }
    if (xCount === 0) xTitle = null;
    const hasXCol = xTitle !== null && (xCount as number) > 0;
    // Ordered layout entries (present or missing), each with its resolved
    // count — the emission loops walk this, advancing the CSV cursor by
    // every entry's count whether or not it becomes a Titer column.
    interface LayoutSet {
      set: PrismDataSet | null;
      count: number;
    }
    const layoutSets: LayoutSet[] = setUids.map((_, i) => ({ set: setJsons[i], count: counts[i] as number }));

    // Titer columns: [Title, ...data]. Each entry: name + values per row.
    interface ImportColumn {
      name: string;
      values: (string | null)[];
    }
    const columns: ImportColumn[] = [];
    // CSV column cursor: title col, then X subcolumns, then each dataset's
    // subcolumns. An empty CSV field is an empty cell (null in .hlx), not "".
    // A field that is only whitespace (or only a line break) is empty too.
    let cursor = 0;
    const csvCol = (i: number) =>
      csv.map((r) => {
        const v = r[i];
        if (v === "" || v === undefined) return null;
        const cleaned = cleanText(v);
        return cleaned === "" ? null : normalizeNumber(cleaned, thousandsMode);
      });
    if (hasTitleCol) cursor++; // row titles are read separately below
    if (hasXCol) {
      const xCols: (string | null)[][] = [];
      for (let i = 0; i < (xCount as number); i++) {
        xCols.push(csvCol(cursor));
        cursor++;
      }
      if ((xCount as number) === 1) {
        columns.push({ name: xTitle as string, values: xCols[0] });
      } else if (format === "survival" && xFormat.startsWith("date") && (xCount as number) >= 2) {
        // A survival table's X is time. With dates Prism stores start and
        // end dates; time is the gap between them, in days — exactly what
        // Prism's own survival analysis uses.
        const durations = xCols[0].map((start, r) => daysBetween(start, xCols[1][r] ?? null));
        const unparsed = xCols[0].filter(
          (v, r) => v !== null && v !== "" && durations[r] === null && xCols[1][r] !== null && xCols[1][r] !== "",
        ).length;
        columns.push({ name: xTitle as string, values: durations });
        issues.push({
          severity: "warning",
          message:
            `${displayName}: the X dates were converted to durations in days (end − start), which is what the survival analysis uses as time.` +
            (unparsed > 0 ? ` ${unparsed} row(s) had a date that couldn't be read, so their time is empty.` : ""),
        });
        // The durations are days only when the file says Days — anything
        // else (Hours, Weeks, …) is a different time scale, so say so.
        const xUnits = xSet?.dateTimeConversion?.units;
        if (xUnits !== undefined && xUnits !== "Days") {
          issues.push({
            severity: "warning",
            message: `${displayName}: the X dates use “${xUnits}” units, but the durations were converted to days; check the time scale before using them.`,
          });
        }
      } else {
        // Titer tables hold one X column: keep the first subcolumn (the
        // value; for an error-bar X the second is the error) and say so.
        columns.push({ name: xTitle as string, values: xCols[0] });
        issues.push({
          severity: "warning",
          message: `${displayName}: the X dataset has ${xCount} subcolumns; only the first was imported as X.`,
        });
      }
      // An XY table whose X dataset says date/elapsed (seq 332): keep the
      // format and its conversion, so a .prism round-trip preserves it. Only
      // when at least one X value actually reads as a date/elapsed time — a
      // numeric X with a date format stays numbers. Survival X is handled
      // above (durations in days), never as a date column.
      if (format === "xy" && xFormat.startsWith("date") && xCols[0]?.some((v) => parseDateCell(v) !== null)) {
        xDateFormat = "date";
        xDateConversion = prismDateTimeConversion(xSet?.dateTimeConversion);
        if (xSet?.dateTimeConversion?.units === "Months") {
          issues.push({
            severity: "warning",
            message: `${displayName}: the X dates use “Months” units, which Titer doesn't convert (a month isn't a fixed length) — days were used instead.`,
          });
        }
      } else if (format === "xy" && xFormat === "elapsed" && xCols[0]?.some((v) => parseElapsedCell(v) !== null)) {
        xDateFormat = "elapsed";
        xDateConversion = prismDateTimeConversion(xSet?.dateTimeConversion);
      }
    }
    let groups: number | undefined;
    let replicates: number | undefined;
    let summaryFormat: SummaryFormat | undefined;
    // Emitted Titer column names per dataset uid, for the analyses loop:
    // an analysis names its input dataset, not a column, so the importer
    // must know which columns each dataset became (the first is the
    // dataset's mean column for summary formats).
    const datasetColumns: Record<string, string[]> = {};
    // The data-column index of each dataset's columns (0-based, X
    // first) — recorded as the columns are emitted, so a same-titled
    // dataset's position is known without a name lookup (TITER-588
    // follow-up). `columns.length` at push time IS the index: the
    // runner's Column[] is the emitted data columns in order.
    const datasetColumnIndexes: Record<string, number[]> = {};
    if (format === "grouped") {
      groups = layoutSets.filter((e) => e.set !== null).length;
      // A dataset may hold more subcolumns than the table's
      // replicatesCount declares — the group spans the widest dataset,
      // never fewer columns than a dataset actually has. The count is
      // the sanitized one: a raw 1e9 here fabricated that many padded
      // subcolumns per group (sweep 136).
      const widestGroup = Math.max(
        0,
        ...layoutSets.filter((e) => e.set !== null).map((e) => e.count),
      );
      replicates = Math.max(replicatesCount ?? 0, widestGroup);
      // Padding every group out to a replicatesCount wider than any
      // dataset fabricates empty subcolumns; that is only the file's
      // trailing-empty shape while the padded span fits the declared
      // width (or, absent a declaration, the import ceiling). Past
      // that it is a contradiction, not data — pad only to the widest
      // dataset and say so, instead of walking the fabricated columns.
      const paddedSpan =
        titleCols +
        (xCount as number) +
        layoutSets.reduce((n, e) => n + (e.set === null ? e.count : 0), 0) +
        groups * replicates;
      if (
        replicates > widestGroup &&
        ((numberOfColumns !== undefined && paddedSpan > numberOfColumns) ||
          paddedSpan > MAX_PRISM_DECLARED)
      ) {
        issues.push({
          severity: "warning",
          message: `${displayName}: the table's replicatesCount (${replicatesCount}) would pad each group to ${replicates} subcolumns, wider than ${numberOfColumns !== undefined ? `the file's ${numberOfColumns} declared columns` : `the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling`}; groups were padded only to the widest dataset (${widestGroup} subcolumn${widestGroup === 1 ? "" : "s"}).`,
        });
        replicates = widestGroup;
      }
      // The final grouped width itself must fit the ceiling: with
      // replicates == widestGroup the padding clamp above never runs,
      // yet groups * replicates can still fabricate millions of
      // padded subcolumns (100 groups, widths [30000, 1, …] — known
      // sum 30,099, emitted 3,000,000; CodeRabbit #359 major). There
      // is no narrower honest width, so refuse the table.
      const finalSpan =
        titleCols +
        (xCount as number) +
        layoutSets.reduce((n, e) => n + (e.set === null ? e.count : 0), 0) +
        groups * replicates;
      if (finalSpan > MAX_PRISM_DECLARED) {
        issues.push({
          severity: "warning",
          message: `${displayName}: its ${groups} groups padded to ${replicates} subcolumns each would span ${finalSpan} columns, over the ${MAX_PRISM_DECLARED.toLocaleString()} import ceiling; the table was left out rather than fabricating columns.`,
        });
        continue;
      }
      // One group's summary format: the format whose subcolumn labels
      // span the group's full width — the table's format first (BUG-9
      // precedence: a y_cv_n table whose datasets say y_sd_n still means
      // Mean/CV/N), then the dataset's own — unless the dataset explicitly
      // says replicates (y_replicates), which stays Y1…Yn. A format that
      // doesn't span the width never mislabels columns.
      const groupFormat = (setFormat: string): SummaryFormat | undefined => {
        if (setFormat === "y_replicates") return undefined;
        const tableFmt = SUMMARY_FORMAT_BY_PRISM_DATAFORMAT[dataFormat];
        if (tableFmt !== undefined && summarySubcolumns(tableFmt).length === replicates) return tableFmt;
        const own = SUMMARY_FORMAT_BY_PRISM_DATAFORMAT[setFormat];
        if (own !== undefined && summarySubcolumns(own).length === replicates) return own;
        return undefined;
      };
      const formatsUsed: (SummaryFormat | undefined)[] = [];
      for (let li = 0; li < layoutSets.length; li++) {
        const entry = layoutSets[li];
        if (entry.set === null) {
          cursor += entry.count;
          continue;
        }
        // A group name must be colon-free — seriesKeyOf splits at the
        // first ":" (the .pzfx importer sanitizes the same way): a title
        // like "1:10" would become "1:10:Y1" and split into group "1".
        const group = (plainTitle(entry.set.title) || "Group").replace(/:/g, "-");
        const formatUsed = groupFormat(entry.set.format ?? "");
        formatsUsed.push(formatUsed);
        const labels = formatUsed !== undefined ? summarySubcolumns(formatUsed) : [];
        const names =
          labels.length > 0
            ? labels.map((s) => `${group}:${s}`)
            : Array.from({ length: replicates as number }, (_, i) => `${group}:Y${i + 1}`);
        datasetColumns[setUids[li]] = [...names];
        datasetColumnIndexes[setUids[li]] = [];
        // A ragged group is padded with empty subcolumns to `replicates`,
        // so the grid stays rectangular and leadOf sees a full group.
        for (let i = 0; i < (replicates as number); i++) {
          datasetColumnIndexes[setUids[li]].push(columns.length);
          if (i < entry.count) {
            columns.push({ name: names[i], values: csvCol(cursor) });
            cursor++;
          } else {
            columns.push({ name: names[i], values: Array.from({ length: csv.length }, () => null) });
          }
        }
      }
      // The table's summaryFormat: set only when every present group was
      // named with the same summary format — a mixed table stays
      // replicates at the table level, so no group is misread as
      // summaries.
      summaryFormat =
        formatsUsed.length > 0 && formatsUsed.every((f) => f !== undefined && f === formatsUsed[0])
          ? formatsUsed[0]
          : undefined;
    } else {
      for (let li = 0; li < layoutSets.length; li++) {
        const entry = layoutSets[li];
        if (entry.set === null) {
          cursor += entry.count;
          continue;
        }
        // Naming precedence (BUG-9): the table-level dataFormat wins when
        // it describes this dataset (its suffix list matches the
        // subcolumn count) — real Prism files store the specific
        // statistic there: a y_cv_n table whose datasets say y_sd_n
        // still means MEAN/CV/N, not MEAN/SD/N. When the table format
        // doesn't fit (a mixed table: an xy table's "XX error" dataset
        // is y_single beside y_sd_n Y datasets, so the table says
        // y_single), the dataset's own format carries the meaning —
        // Ya_MEAN/Ya_SD/Ya_N, not Ya_1/Ya_2/Ya_3. Anything else falls
        // back to _1/_2/_3 inside subcolumnNames.
        const setFormat = entry.set.format ?? "";
        const names = subcolumnNames(
          plainTitle(entry.set.title),
          summaryFits(dataFormat, entry.count)
            ? dataFormat
            : summaryFits(setFormat, entry.count)
              ? setFormat
              : dataFormat,
          entry.count,
        );
        datasetColumns[setUids[li]] = [...names];
        datasetColumnIndexes[setUids[li]] = [];
        for (let i = 0; i < entry.count; i++) {
          datasetColumnIndexes[setUids[li]].push(columns.length);
          columns.push({ name: names[i], values: csvCol(cursor) });
          cursor++;
        }
      }
    }

    const rowTitles = hasTitleCol
      ? csv.map((r) => (r[0] === "" || r[0] === undefined ? null : cleanText(r[0]) || null))
      : [];
    const hasRowTitles = rowTitles.some((v) => v !== null && v !== "");
    const rowCount = Math.max(0, ...columns.map((c) => c.values.length), rowTitles.length);
    if (rowCount === 0 || columns.length === 0) {
      issues.push({ severity: "warning", message: `${displayName} holds no data. It was left out.` });
      continue;
    }
    // CSV columns the converter consumed: title + every X subcolumn + every
    // dataset subcolumn — from the layout, not from the Titer columns
    // (missing datasets consume CSV columns without becoming Titer ones,
    // and multi-subcolumn X collapses into one Titer column).
    const consumedCols = titleCols + (xCount as number) + layoutSets.reduce((n, e) => n + e.count, 0);
    if (numberOfColumns !== undefined && numberOfColumns > consumedCols) {
      issues.push({
        severity: "warning",
        message: `${displayName}: the file holds ${numberOfColumns} columns but only ${consumedCols} map to Titer columns; the extra columns were left out.`,
      });
    }

    let helixType: TableType;
    if (format === "xy") helixType = "xy";
    else if (format === "survival") helixType = "survival";
    else if (format === "grouped") helixType = "grouped";
    else if (format === "contingency") helixType = "contingency";
    else if (format === "multivariable") helixType = "multiple";
    else if (format === "column") helixType = "column";
    else if (format === "parts_of_whole") helixType = "parts-of-whole";
    else if (format === "nested") {
      // A Prism nested table is one of Prism's formats, but Titer's nested
      // table needs its own structure — import as Column, never silently.
      helixType = "column";
      issues.push({
        severity: "warning",
        message: `${displayName}: Prism nested tables import as Column — convert it back with Table ▸ Convert Imported Nested Table… (each “Group_1” subcolumn regroups into its group), or with the titer_convert_nested_import tool.`,
      });
    } else {
      helixType = "column";
      issues.push({
        severity: "warning",
        message: `${displayName}: table format “${format}” isn't one Titer knows; it was imported as a Column table.`,
      });
    }
    if (format === "survival") {
      issues.push({
        severity: "warning",
        message: `${displayName}: imported as a Survival table (time in X, event codes 1 = event, 0 = censored in each group) — the survival graph and log-rank analysis apply to it.`,
      });
    }
    if (isSummaryFormat(dataFormat)) {
      issues.push({
        severity: "warning",
        message: `${displayName}: the values are summaries (${dataFormat}), not raw replicates — don't run group comparisons on them as if they were.`,
      });
    }

    // Sweep 162: a multivariable table's VariableDataSets carry each
    // variable's currentType/isManual — read them back into
    // variableTypes (manual sticks, auto re-detects on edit, per
    // variable-types.ts), or a hand-set numeric-coded categorical
    // re-imports as continuous and a hand-set label is lost, in
    // Titer-written and genuine Prism 11 files alike. The file
    // carries no label-variable CHOICE (the writer names it lost),
    // so a label-typed column becomes the label variable — the
    // first hand-set (manual) label if there is one, else the
    // first label; any others stay label-typed. A duplicated
    // column name's entry is its last dataset's, matching
    // variable-types' ownership.
    let importedVariableTypes: TableData["variableTypes"];
    if (format === "multivariable") {
      const types: NonNullable<TableData["variableTypes"]> = {};
      layoutSets.forEach((entry, li) => {
        const currentType = entry.set?.currentType;
        if (currentType === undefined) return;
        if (currentType !== "continuous" && currentType !== "categorical" && currentType !== "label") {
          issues.push({
            severity: "warning",
            message: `${displayName}: dataset “${plainTitle(entry.set?.title) || "Y"}” carries variable type “${currentType}”, which Titer doesn't know; that column's type was left to auto-detect.`,
          });
          return;
        }
        for (const name of datasetColumns[setUids[li]] ?? []) {
          // defineProperty, not assignment: a column named
          // "__proto__" must become an entry, not the prototype
          // (the variable-types.ts rule for name-keyed records).
          Object.defineProperty(types, name, {
            value: { type: currentType, manual: entry.set?.isManual === true },
            enumerable: true,
            writable: true,
            configurable: true,
          });
        }
      });
      if (Object.keys(types).length > 0) importedVariableTypes = types;
    }
    // Sweep 163: derive the label variable from the FINAL types
    // map, in column order (first manual label, else first label).
    // Tracking first-seen label datasets disagreed with the
    // last-wins types map on duplicate titles: a label "Dup"
    // followed by a continuous "Dup" left labelVariable pointing
    // at the continuous column.
    const importedLabelVariable = importedVariableTypes
      ? (() => {
          const seen = new Set<string>();
          let firstLabel: string | undefined;
          for (const c of columns) {
            if (seen.has(c.name)) continue;
            seen.add(c.name);
            const entry = Object.hasOwn(importedVariableTypes, c.name)
              ? importedVariableTypes[c.name]
              : undefined;
            if (entry?.type !== "label") continue;
            if (entry.manual) return c.name;
            firstLabel ??= c.name;
          }
          return firstLabel;
        })()
      : undefined;

    const data: TableData = {
      columns: ["Title", ...columns.map((c) => c.name)],
      rows: Array.from({ length: rowCount }, (_, r) => [
        hasRowTitles ? (rowTitles[r] ?? null) : null,
        ...columns.map((c) => c.values[r] ?? null),
      ]),
      ...(importedVariableTypes ? { variableTypes: importedVariableTypes } : {}),
      ...(importedLabelVariable !== undefined ? { labelVariable: importedLabelVariable } : {}),
      ...(groups !== undefined && replicates !== undefined ? { groups, replicates } : {}),
      ...(summaryFormat !== undefined ? { summaryFormat } : {}),
      ...(xDateFormat === undefined
        ? {}
        : { xFormat: xDateFormat, ...(xDateConversion === undefined ? {} : { xConversion: xDateConversion }) }),
    };
    // Excluded cells (BUG-10): real Prism flags struck-through cells in
    // the dataset JSON (see excludedRowsBySubcolumn); the values stay in
    // data.csv, so the reader must restore the flag or the values come
    // back as live data. Keys are full-grid "row,col" (col 0 = row
    // titles, never excluded); the Titer columns are [X?] + each present
    // dataset's subcolumns, in order — a missing dataset consumes CSV
    // columns but becomes no Titer column, so the cursor below advances
    // only for present datasets.
    {
      const excludedKeys: string[] = [];
      const collect = (set: PrismDataSet | null, count: number, firstCol: number, label: string) => {
        if (!set) return;
        const { excluded, problems } = excludedRowsBySubcolumn(set, count, rowCount);
        for (const p of problems) {
          issues.push({ severity: "warning", message: `${displayName}: ${label} — ${p}.` });
        }
        excluded.forEach((rows, j) => {
          for (const r of rows) excludedKeys.push(`${r},${firstCol + j}`);
        });
      };
      if (hasXCol && xSet) collect(xSet, 1, 1, "the X dataset");
      let colCursor = 1 + (hasXCol ? 1 : 0);
      for (const entry of layoutSets) {
        if (entry.set === null) continue;
        collect(entry.set, entry.count, colCursor, `dataset “${plainTitle(entry.set.title) || "Y"}”`);
        // A grouped group occupies `replicates` Titer columns (ragged
        // groups are padded), not just its own `entry.count` — advancing
        // by entry.count would file the next group's EXCLUDED cells onto
        // the padded columns.
        colCursor += format === "grouped" ? (replicates as number) : entry.count;
      }
      if (excludedKeys.length) {
        excludedKeys.sort((a, b) => {
          const [ar, ac] = a.split(",").map(Number);
          const [br, bc] = b.split(",").map(Number);
          return ar - br || ac - bc;
        });
        data.excluded = excludedKeys;
      }
    }
    const node: ProjectNode = {
      id: genId("table"),
      type: "table",
      name,
      parentId: null,
      tableType: helixType,
      data,
    };
    nodes[node.id] = node;
    rootOrder.push(node.id);
    childOrder[node.id] = [];
    tableNodeBySheet.set(sheetUid, node.id);
    prismIndex.tables.push({
      sheetUid,
      tableUid,
      nodeId: node.id,
      name,
      format,
      dataFormat,
      datasetUids: setUids,
      datasetColumns,
      datasetColumnIndexes,
      datasetSubcolumnCounts: Object.fromEntries(layoutSets.map((e, i) => [setUids[i], e.count])),
      ...(replicatesCount !== undefined ? { replicatesCount } : {}),
    });
    report.tables.push(name);
    if (snapshot) {
      issues.push({
        severity: "warning",
        message: `${displayName} was imported from the saved Transform result. It is a snapshot of the values in the Prism file.`,
      });
    }
  }

  // ── Info sheets ──
  // `info/<uid>/sheet.json` holds the constants (name + string value) and
  // the notes; the sheet has no table link in the format Titer can trust
  // (no `table` reference on an InfoSheet), so it opens as project info.
  // The trailing empty-named constant Prism writes (name "" + value "") is
  // the new-row placeholder, not a constant — it is left out.
  interface PrismInfoSheet {
    // Prism sometimes writes the title / notes / constant values as a
    // rich-text object `{ string, version, formatting }` instead of a
    // plain string (real files: capsanoicids, dilution-analysis,
    // senolytics-25hc — BUG-5). `plainTitle` unwraps those; the types
    // say so here so the lie can't reach the writer again.
    title?: string | { string?: string };
    notesText?: string | { string?: string };
    constants?: {
      name?: string | { string?: string };
      value?: string | number | { string?: string };
      notes?: string;
    }[];
  }
  for (const infoUid of infoSheets) {
    const sheet = await readJson<PrismInfoSheet>(`info/${infoUid}/sheet.json`);
    if (!sheet) {
      issues.push({ severity: "warning", message: `Info sheet “${infoUid}” has no sheet.json; it was left out.` });
      continue;
    }
    // Titles map first (as before); the sheet's own title is the fallback,
    // unwrapped — it can also be a rich-text object.
    const name = titleOf(infoUid, plainTitle(sheet.title) || "Project info");
    const constants = readInfoConstants(
      (Array.isArray(sheet.constants) ? sheet.constants : []).map((c) => ({
        id: newConstantId(),
        name: plainTitle(c.name),
        value:
          c.value === undefined
            ? ""
            : typeof c.value === "object" && c.value !== null
              ? plainTitle(c.value)
              : String(c.value),
        // A `notes` string on a constant is not part of the verified
        // Prism shape and Titer's writer never emits one (it warns and
        // leaves constant notes in Titer instead) — but if a file carries
        // one anyway, keep it through readInfoConstants rather than
        // stripping it silently.
        ...(typeof c.notes === "string" && c.notes !== "" ? { notes: c.notes } : {}),
      })),
    );
    const node: ProjectNode = {
      id: genId("info"),
      type: "info",
      name,
      parentId: null,
      info: { constants, notes: plainMultiline(sheet.notesText), linkedTableId: null },
    };
    nodes[node.id] = node;
    rootOrder.push(node.id);
    report.infoSheetNames.push(name);
  }

  // ── Analyses ──
  for (const analysisUid of analysisSheets) {
    const sheet = analysisByUid.get(analysisUid);
    if (!sheet) {
      issues.push({ severity: "warning", message: `Analysis “${analysisUid}” has no sheet.json; it was left out.` });
      continue;
    }
    const name = plainTitle(sheet.title) || titleOf(analysisUid, "Imported analysis");
    const inputSheetUid = sheet.inputSheets?.[0]?.uid;
    const parentId = inputSheetUid ? tableNodeBySheet.get(inputSheetUid) : undefined;
    if (!parentId) {
      issues.push({
        severity: "warning",
        message: `Analysis “${name}” has no input table in this file; it was left out.`,
      });
      continue;
    }
    const params = await readJson<PrismAnalysisParameters>(`analyses/${analysisUid}/parameters.json`);
    const analysisClass = sheet.analysisClass ?? params?.analysisClass ?? "";

    if (analysisClass === "NONLINEAR_REGRESSION") {
      const primaryModel = params?.content?.model;
      const equation = (primaryModel?.equation?.name ?? "").trim();
      const primary = readPrismFitModel(primaryModel);
      if (!primary) {
        report.analysesUnsupported.push(`${name} (nonlinear model “${equation}” — Prism import mapping unavailable)`);
        continue;
      }
      const inputs = sheet.inputDataSets ?? [];
      if (inputs.length === 0) {
        issues.push({
          severity: "warning",
          message: `Analysis “${name}” (nonlinear model “${equation}”) has no input datasets; it was left out.`,
        });
        continue;
      }
      if (primary.unsupported.length) {
        issues.push({
          severity: "warning",
          message: `Analysis “${name}”: constraints on ${primary.unsupported.join(", ")} were not transferred. The refit may differ from Prism.`,
        });
      }
      const saved = await readJson<PrismSavedFitResults>(`analyses/${analysisUid}/results.json`);
      const incompleteFits = new Map<string, string>();
      for (const record of Object.values(saved?.content?.models ?? {})) {
        const problem = archivedPrismFitProblem(record?.value?.status);
        const dataset = inputDatasetUid(record?.id?.col);
        if (problem && dataset) {
          incompleteFits.set(JSON.stringify([dataset, record?.id?.model?.name ?? "Model 1"]), problem);
        }
      }
      const warnArchivedFit = (dataset: string | undefined, model: string, name: string) => {
        const problem = incompleteFits.get(JSON.stringify([dataset, model]));
        if (problem) issues.push({ severity: "warning", message: `Analysis “${name}”: the archived Prism fit ${problem}.` });
      };
      const comparison = params?.content?.modelComparison;
      const alternate = comparison?.type === "CONSTRAINED_PARAMETER"
        ? readPrismFitModel(comparison.modelToCompare) : undefined;
      const alternateParams = alternate && !alternate.unsupported.length ? alternate.params : undefined;
      if (comparison?.type && comparison.type !== "NO_COMPARISON") {
        const data = comparison.type === "CONSTRAINED_PARAMETER"
          ? savedComparisonTable(saved)
          : undefined;
        if (data) {
          const summary: ProjectNode = {
            id: genId("table"),
            type: "table",
            name: `${name} — Saved Prism comparison`,
            parentId: null,
            tableType: "column",
            data,
            notes: "Extra sum-of-squares F test from the Prism archive. These saved results are a snapshot.",
          };
          nodes[summary.id] = summary;
          rootOrder.push(summary.id);
          childOrder[summary.id] = [];
          report.tables.push(summary.name);
        }
        if (!alternateParams || !data) {
          const missing = [!alternateParams ? "the alternate model" : "", !data ? "the comparison test" : ""]
            .filter(Boolean).join(" and ");
          issues.push({ severity: "warning", message: `Analysis “${name}”: Prism import omitted ${missing}.` });
        }
      }
      const dataSettings = params?.content?.data;
      const inputSettings: Pick<NonlinearRegressionParams, "replicates" | "fitXMin" | "fitXMax" | "ciMethod"> = {};
      // Seq 705: the Confidence tab's CI method — profile-likelihood
      // is Prism's default, Wald its asymptotic alternative.
      const ciMethod = params?.content?.confidence?.ciMethod;
      if (ciMethod === "PROFILE_LIKELIHOOD") inputSettings.ciMethod = "profile";
      else if (ciMethod === "WALD") inputSettings.ciMethod = "wald";
      else if (ciMethod !== undefined)
        issues.push({
          severity: "warning",
          message: `Analysis “${name}”: the ${ciMethod} confidence intervals are not transferred — Titer reports Wald intervals.`,
        });
      // Titer's intervals are 95% (the writer emits confidenceLevel:
      // 95.0); a Prism fit at another level must not silently become 95%.
      const confidenceLevel = params?.content?.confidence?.confidenceLevel;
      if (
        typeof confidenceLevel === "number" &&
        Number.isFinite(confidenceLevel) &&
        Math.abs(confidenceLevel - 95) > 1e-9
      )
        issues.push({
          severity: "warning",
          message: `Analysis “${name}”: Prism's ${confidenceLevel}% confidence level is not transferred — Titer reports 95% confidence intervals.`,
        });
      if (dataSettings?.handleReplicatesAs === "AVERAGE") inputSettings.replicates = "means";
      const min = dataSettings?.range?.minX;
      const max = dataSettings?.range?.maxX;
      const lower = min?.enabled === true ? min.value : undefined;
      const upper = max?.enabled === true ? max.value : undefined;
      const finiteLower = typeof lower === "number" && Number.isFinite(lower);
      const finiteUpper = typeof upper === "number" && Number.isFinite(upper);
      if ((min?.enabled === true && !finiteLower) || (max?.enabled === true && !finiteUpper) ||
          (finiteLower && finiteUpper && lower > upper)) {
        issues.push({ severity: "warning", message: `Analysis “${name}”: the archive has an invalid fitted X range. Titer will fit the full range.` });
      } else {
        if (finiteLower) inputSettings.fitXMin = lower;
        if (finiteUpper) inputSettings.fitXMax = upper;
      }
      const createdNodeIds: string[] = [];
      nonlinearNodesBySheetUid[analysisUid] = createdNodeIds;
      const alternateNodeIds: string[] = [];
      if (alternateParams) alternateNonlinearNodesBySheetUid[analysisUid] = alternateNodeIds;
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      for (const ds of inputs) {
        const dsUid = inputDatasetUid(ds);
        const yColumn = dsUid ? parentEntry?.datasetColumnIndexes?.[dsUid]?.[0] : undefined;
        if (yColumn === undefined) {
          issues.push({ severity: "warning", message: `Analysis “${name}” (dataset “${dsUid ?? "?"}”) has no imported columns; it was left out.` });
          continue;
        }
        // A bare-string entry carries no dataset title (real Prism writes
        // analysis inputs as objects — the string form is tolerated, not
        // expected); the node is still named, just without the (dataset).
        const y = typeof ds === "string" ? undefined : plainTitle(ds.title);
        // Two datasets may share a title, and the runner resolves `y`
        // by name — the first match — so a fit linked to the second
        // same-titled dataset would silently recompute on the first.
        // The dataset's emitted column index pins the identity (the
        // TITER-588 positional fix, applied here to the
        // nonlinear-regression branch): the runner uses the column at
        // this index, and a moved or missing column is an error, never
        // a silent re-fit on another same-named column. The node name
        // keeps the shared title — the identity lives in the params,
        // not the label.
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name: y ? `${name} (${y})` : name,
          parentId,
          analysisType: "nonlinear-regression",
          analysisParams: { ...primary.params, ...inputSettings, ...(y ? { y } : {}), yColumn },
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(node.name);
        createdNodeIds.push(node.id);
        warnArchivedFit(dsUid, "Model 1", node.name);
        if (alternateParams) {
          const alternateNode: ProjectNode = {
            ...node,
            id: genId("analysis"),
            name: `${node.name} — Alternate model`,
            analysisParams: { ...alternateParams, ...inputSettings, ...(y ? { y } : {}), yColumn },
          };
          nodes[alternateNode.id] = alternateNode;
          childOrder[parentId].push(alternateNode.id);
          report.analyses.push(alternateNode.name);
          alternateNodeIds.push(alternateNode.id);
          warnArchivedFit(dsUid, "Model 2", alternateNode.name);
        }
        // The regen planner links a graph to this analysis by its input
        // dataset's uid — the graph's `inputDataSets` entry. When a
        // second analysis fits the same dataset the map keeps only the
        // last writer: record the dataset as multi-fit so the planner
        // never trusts that entry for a fitted line (TITER-590).
        if (dsUid) {
          if (
            prismIndex.analysisNodeByDatasetUid[dsUid] !== undefined &&
            prismIndex.analysisNodeByDatasetUid[dsUid] !== node.id
          ) {
            multiFitDatasetUids.add(dsUid);
          }
          prismIndex.analysisNodeByDatasetUid[dsUid] = node.id;
        }
      }
      await linkAnalysisResultDatasets(sheet, analysisUid, createdNodeIds);
    } else if (analysisClass === "SURVIVAL") {
      const node: ProjectNode = {
        id: genId("analysis"),
        type: "analysis",
        name,
        parentId,
        analysisType: "survival",
        // One curve test per node. Seq 704: read which test Prism was
        // asked for instead of always assuming log-rank — Gehan–
        // Breslow–Wilcoxon alone maps to curveTest "gehan"; when both
        // were asked, log-rank lands and the report names the other.
        analysisParams: {
          curveTest:
            params?.content?.calc?.twoGroupsGehanBreslowWilcoxonTest === true &&
            params?.content?.calc?.twoGroupsLogrankTest !== true
              ? "gehan"
              : "logrank",
          correction: "holm",
        },
      };
      nodes[node.id] = node;
      childOrder[parentId].push(node.id);
      report.analyses.push(name);
      await linkResultGraphDatasets(sheet, analysisUid, parentId, node.id);
      if (
        params?.content?.calc?.twoGroupsGehanBreslowWilcoxonTest === true &&
        params?.content?.calc?.twoGroupsLogrankTest === true
      )
        issues.push({
          severity: "warning",
          message: `Analysis “${name}”: Prism asked for both log-rank and Gehan–Breslow–Wilcoxon — the log-rank test is imported; run Gehan–Breslow–Wilcoxon as a second survival analysis.`,
        });
    } else if (analysisClass === "SIMPLE_LINEAR_REGRESSION") {
      // Prism's Simple Linear Regression: an XY table's Y data set
      // regressed on X. Titer runs the same fit (linear-regression), so
      // the node is restored with the dataset it fitted — the values
      // themselves are never copied (Titer recomputes every analysis
      // from the table when the project opens). The fitted graph is
      // follow-up work (TITER-590); only the analysis transfers here.
      const inputs = sheet.inputDataSets ?? [];
      if (inputs.length === 0) {
        issues.push({
          severity: "warning",
          message: `Analysis “${name}” has no input datasets; it was left out.`,
        });
        continue;
      }
      // Prism only offers this analysis on XY data.
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      if (parentEntry?.format !== "xy") {
        report.analysesUnsupported.push(
          `${name} (SIMPLE_LINEAR_REGRESSION — the source table isn't an XY table)`,
        );
        continue;
      }
      const content = params?.content ?? {};
      // Seq 706: the line — unconstrained, forced through the origin,
      // or constrained through any fixed point (Titer fits all three).
      let forceOrigin = false;
      let fixedPoint: { x: number; y: number } | undefined;
      if (content.model?.constrainLineToFixedPoint === true) {
        const fx = typeof content.model.fixedPoint?.x === "number" ? content.model.fixedPoint.x : 0;
        const fy = typeof content.model.fixedPoint?.y === "number" ? content.model.fixedPoint.y : 0;
        if (fx === 0 && fy === 0) forceOrigin = true;
        else fixedPoint = { x: fx, y: fy };
      }
      // Seq 706: interpolation CIs and the runs test transfer as
      // params; interpolated values and the model-comparison test
      // still don't, and the report says so.
      const calc = content.calc ?? {};
      const extras: Record<string, unknown> = {};
      if (calc.yCI?.enabled === true && typeof calc.yCI.x === "number" && Number.isFinite(calc.yCI.x))
        extras.interpolateX = calc.yCI.x;
      if (calc.xCI?.enabled === true && typeof calc.xCI.y === "number" && Number.isFinite(calc.xCI.y))
        extras.interpolateY = calc.xCI.y;
      if (calc.departureFromLinearityTest === true) extras.runsTest = true;
      const notTransferred: string[] = [];
      if (calc.interpolation === true) notTransferred.push("interpolated values");
      if (calc.modelComparisonTest === true) notTransferred.push("the model-comparison test");
      if (notTransferred.length > 0) {
        issues.push({
          severity: "warning",
          message: `Analysis “${name}”: ${notTransferred.join("; ")} ${notTransferred.length === 1 ? "is" : "are"} not transferred.`,
        });
      }
      const handleReplicates = content.data?.handleReplicatesAs;
      const createdNodeIds: string[] = [];
      for (const ds of inputs) {
        const dsUid = inputDatasetUid(ds);
        const yTitle = typeof ds === "string" ? undefined : plainTitle(ds.title);
        const cols = dsUid ? parentEntry.datasetColumns[dsUid] : undefined;
        if (!cols || cols.length === 0) {
          issues.push({
            severity: "warning",
            message: `Analysis “${name}” (dataset “${yTitle ?? dsUid ?? "?"}”) has no imported columns; it was left out.`,
          });
          continue;
        }
        // A summary dataset (mean/SD/N…) fits its means, as Prism does —
        // the first subcolumn is the mean. Seq 706: a replicates
        // dataset fits pooled (each replicate a point) or averaged at
        // each X (handleReplicatesAs=AVERAGE), as Prism does — the
        // runner resolves the dataset by its title + column pin.
        // A generated summary's first subcolumn is `<title>_MEAN` beside
        // its SD/SEM/N siblings; a raw single column merely titled
        // `…_MEAN` (Low#46) has no siblings and keeps its title.
        const isSummary = cols.length > 1 && cols[0].endsWith("_MEAN");
        const isReplicates = cols.length > 1 && !isSummary;
        const y = isReplicates ? yTitle || cols[0].replace(/_1$/, "") : cols[0];
        // Two datasets may share a title, and the runner resolves `y`
        // by name — the first match — so a fit linked to the second
        // same-titled dataset would silently recompute on the first.
        // The dataset's emitted column index pins the identity
        // (TITER-588 follow-up): the runner uses the column at this
        // index, and a moved or missing column is an error, never a
        // silent re-fit on another same-named column. The node name
        // keeps the shared title — the identity lives in the params,
        // not the label.
        const yColumn = dsUid ? parentEntry.datasetColumnIndexes?.[dsUid]?.[0] : undefined;
        // Low#45: a bare same-titled dataset beside this replicates family
        // makes the (y, yColumn) pin unresolvable under xyDataSetAt's
        // stale-column guard — record the emitted extent as the pin's
        // explicit identity so the family still resolves, while pins
        // without it keep the guard for genuine later shifts.
        const bareCoexists =
          isReplicates &&
          Object.values(parentEntry.datasetColumns).flat().includes(y) &&
          !cols.includes(y);
        const displayY = yTitle || y;
        if (isSummary) {
          issues.push({
            severity: "warning",
            message: `Analysis “${name}”: dataset “${displayY}” is a mean/SD/N table — the fit uses the mean values only; the error columns are not part of the fit.`,
          });
        }
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name: `${name} (${displayY})`,
          parentId,
          analysisType: "linear-regression",
          analysisParams: {
            y,
            ...(yColumn !== undefined ? { yColumn } : {}),
            ...(bareCoexists ? { yReplicates: cols.length } : {}),
            forceOrigin,
            ...(fixedPoint ? { fixedPoint } : {}),
            ...extras,
            ...(isReplicates && handleReplicates === "AVERAGE" ? { replicates: "means" as const } : {}),
          },
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(node.name);
        createdNodeIds.push(node.id);
        // The regen planner links a graph to this analysis by its input
        // dataset's uid — the graph's `inputDataSets` entry. When a
        // second analysis fits the same dataset the map keeps only the
        // last writer: record the dataset as multi-fit so the planner
        // never trusts that entry for a fitted line (TITER-590).
        if (dsUid) {
          if (
            prismIndex.analysisNodeByDatasetUid[dsUid] !== undefined &&
            prismIndex.analysisNodeByDatasetUid[dsUid] !== node.id
          ) {
            multiFitDatasetUids.add(dsUid);
          }
          prismIndex.analysisNodeByDatasetUid[dsUid] = node.id;
        }
      }
      await linkAnalysisResultDatasets(sheet, analysisUid, createdNodeIds);

    } else if (
      analysisClass === "T_TESTS_AND_NONPARAMETRIC" ||
      analysisClass === "ONE_SAMPLE_TESTS" ||
      analysisClass === "ONE_WAY_ANOVA" ||
      analysisClass === "TWO_WAY_ANOVA"
    ) {
      // Seq 704: group-comparison analyses — the most common Prism work.
      // Titer recomputes each from the imported table (compare-two-
      // groups / one-sample-t / anova / kruskal-wallis / two-way-anova),
      // so the node carries the design + options, restricted to the
      // input datasets Prism analyzed (`sets`). Anything Titer cannot
      // express is named in the report, never silently dropped; a
      // design with no Titer equivalent is listed, not imported wrong.
      const content = params?.content ?? {};
      const design = content.experimentalDesign ?? "";
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      // Resolve each input dataset to the Titer data-set name `sets`
      // selects by: a grouped table's group (the "Group:Y1" prefix),
      // else the dataset's first emitted column (a summary dataset's
      // mean column names its set, as readTable names it).
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        if (parentEntry.format === "grouped") return cols[0].split(":")[0];
        // Strip only a generated summary suffix (a `_MEAN` first subcolumn
        // beside its SD/SEM/N siblings); a raw dataset titled `…_MEAN`
        // keeps its exact title (Low#46) or the analysis names a missing set.
        return cols.length > 1 ? cols[0].replace(/_MEAN$/, "") : cols[0];
      };
      const sets = inputs.map((ds) => setNameOf(inputDatasetUid(ds)));
      const unresolved = sets.findIndex((n) => n === undefined);
      if (inputs.length === 0) {
        report.analysesUnsupported.push(`${name} (${analysisClass} — no input datasets in the archive)`);
        continue;
      }
      if (unresolved >= 0) {
        report.analysesUnsupported.push(
          `${name} (${analysisClass} — an input dataset has no imported columns)`,
        );
        continue;
      }
      const setNames = sets as string[];
      // Duplicate titles anywhere in the table, not just among the
      // inputs: Titer selects data sets by name, so a non-input dataset
      // sharing an input's title would be picked up (or picked instead)
      // and the analysis would silently recompute on the wrong data.
      const tableSetNames = (parentEntry?.datasetUids ?? [])
        .map((uid) => setNameOf(uid))
        .filter((n): n is string => n !== undefined);
      const ambiguous = setNames.find((n) => tableSetNames.filter((m) => m === n).length > 1);
      if (ambiguous !== undefined) {
        report.analysesUnsupported.push(
          `${name} (${analysisClass} — another dataset in the table shares the title “${ambiguous}”; Titer selects data sets by name and cannot tell them apart)`,
        );
        continue;
      }
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      if (content.options?.pValueTailType && content.options.pValueTailType !== "P_VALUE_TWO_TAILED")
        warn("the one-tailed P value is not transferred — Titer reports the two-tailed P value.");
      const warnAlpha = (level: number | undefined) => {
        if (typeof level === "number" && Number.isFinite(level) && Math.abs(level - 0.05) > 1e-12)
          warn(
            `Prism's significance level ${level} is not transferred — Titer reports 95% confidence intervals and alpha = 0.05.`,
          );
      };
      warnAlpha(content.options?.significanceLevel);
      const effectSizes = content.report?.effectSizes === true;

      // Post-hoc mapping shared by the ANOVA family. Prism's test names
      // (seq701 fixtures: TUKEY, DUNNET_T3, DUNN, BONFERRONI_SIDAK) to
      // Titer's posthoc values; an unmapped test imports the ANOVA
      // without comparisons and says so.
      const posthocOf = (
        kind: "one-way" | "two-way",
      ): { posthoc: string; control?: string; compared?: string[]; fdrMethod?: string; fdrQ?: number } => {
        const pt = content.postTests;
        if (!pt || pt.type === "NO_TESTS" || pt.type === undefined) return { posthoc: "none" };
        const mc = pt.pairwiseTests?.multipleComparisons;
        warnAlpha(mc?.statistical?.options?.significanceLevel);
        warnAlpha(mc?.noCorrection?.options?.significanceLevel);
        const designType = pt.pairwiseTests?.pairwiseDesign?.type;
        const pairCorrections = ["bonferroni", "sidak", "holm-sidak", "lsd", "fdr"];
        // The comparison design (all pairs / vs control / selected pairs)
        // applied to a mapped method: anything Titer cannot express
        // imports without comparisons and says so — never every pair in
        // place of the chosen ones.
        const withDesign = (
          posthoc: string,
          extra: { fdrMethod?: string; fdrQ?: number } = {},
        ): { posthoc: string; control?: string; compared?: string[]; fdrMethod?: string; fdrQ?: number } => {
          if (posthoc === "dunnett" || designType === "ALL_VS_CONTROL") {
            const control = setNameOf(pt.pairwiseTests?.pairwiseDesign?.controlID?.col?.uid);
            if (!control || !setNames.includes(control)) {
              warn("the control comparison is not transferred — the ANOVA imports without comparisons.");
              return { posthoc: "none" };
            }
            if (posthoc === "dunnett") return { posthoc, control };
            // Vs-control with a pair correction is the chosen pairs
            // (control against each other set) on a one-way ANOVA; a
            // two-way control repeats within each row/group, which only
            // Dunnett expresses here.
            if (kind === "one-way" && pairCorrections.includes(posthoc))
              return {
                posthoc,
                ...extra,
                compared: setNames.filter((n) => n !== control).map((n) => pairKey(control, n)),
              };
            warn(
              `the ${posthoc} comparisons against a control are not transferred — the ANOVA imports without comparisons.`,
            );
            return { posthoc: "none" };
          }
          if (designType && designType !== "ALL_VS_ALL") {
            if (kind === "two-way") {
              warn(
                "the selected-pairs comparison list is not transferred — the ANOVA imports without comparisons (comparing every pair would change the correction).",
              );
              return { posthoc: "none" };
            }
            if (!pairCorrections.includes(posthoc)) {
              warn(
                `the selected-pairs ${posthoc} comparisons are not transferred — the ANOVA imports without comparisons.`,
              );
              return { posthoc: "none" };
            }
            const pairs = pt.pairwiseTests?.pairwiseDesign?.selectedPairIDList ?? [];
            const compared = pairs.flatMap((pair) => {
              const a = setNameOf(pair.first?.col?.uid);
              const b = setNameOf(pair.second?.col?.uid);
              return a && b && a !== b && setNames.includes(a) && setNames.includes(b)
                ? [pairKey(a, b)]
                : [];
            });
            if (compared.length && compared.length === pairs.length) return { posthoc, ...extra, compared };
            warn("the selected-pairs comparison list is not transferred — the ANOVA imports without comparisons.");
            return { posthoc: "none" };
          }
          return { posthoc, ...extra };
        };
        if (mc?.type === "FDR") {
          const methods: Record<string, string> = {
            BENJAMINI_HOCHBERG: "bh",
            BENJAMINI_KRIEGER_YEKUTIELI: "bky",
            BENJAMINI_YEKUTIELI: "by",
          };
          const fdrMethod = methods[mc.fdr?.test ?? ""];
          const level = mc.fdr?.options?.discoveryLevel;
          // Prism writes the discovery level as a fraction (0.05 = Q 5%);
          // Titer's fdrQ is the percent.
          const fdrQ = typeof level === "number" && Number.isFinite(level) ? (level <= 1 ? level * 100 : level) : undefined;
          if (!fdrMethod || fdrQ === undefined || fdrQ < 0.01 || fdrQ > 50) {
            warn("the FDR approach (method or discovery level) is not transferred — the ANOVA imports without comparisons.");
            return { posthoc: "none" };
          }
          if (kind === "one-way" && (fdrMethod !== "bh" || Math.abs(fdrQ - 5) > 1e-9)) {
            warn(
              `the FDR approach (${fdrMethod.toUpperCase()}, Q = ${fdrQ}%) is not transferred — one-way ANOVA's FDR is Benjamini-Hochberg at Q = 5%, so it imports without comparisons.`,
            );
            return { posthoc: "none" };
          }
          return withDesign("fdr", kind === "two-way" ? { fdrMethod, fdrQ } : {});
        }
        if (mc?.type === "NO_CORRECTION") return withDesign("lsd");
        if (mc?.type !== undefined && mc.type !== "STATISTICAL") {
          warn(`the ${mc.type} multiple-comparisons correction is not transferred — the ANOVA imports without comparisons.`);
          return { posthoc: "none" };
        }
        const test = mc?.statistical?.test ?? "";
        const mapped: Record<string, string> = {
          TUKEY: "tukey",
          BONFERRONI: "bonferroni",
          BONFERRONI_SIDAK: "sidak",
          SIDAK: "sidak",
          HOLM_SIDAK: "holm-sidak",
          DUNNETT: "dunnett",
          DUNNET_T3: "t3",
          DUNNETTS_T3: "t3",
          GAMES_HOWELL: "games-howell",
          DUNN: "dunn",
          FISHER_LSD: "lsd",
        };
        const posthoc = mapped[test];
        if (!posthoc) {
          warn(`the ${test || "multiple-comparisons"} post-hoc test is not transferred — the ANOVA imports without comparisons.`);
          return { posthoc: "none" };
        }
        return withDesign(posthoc);
      };

      let nodeType: AnalysisType | undefined;
      let nodeParams: Record<string, unknown> | undefined;
      if (analysisClass === "T_TESTS_AND_NONPARAMETRIC") {
        // Prism presents the difference as B − A when swapDirection is
        // set (its default; seq701 fixture), Titer as first − second,
        // so the set order flips to keep the reported sign Prism's.
        const ordered = content.options?.swapDirection === true && setNames.length === 2
          ? [setNames[1], setNames[0]]
          : setNames;
        const base = { ratio: false, tails: "two-sided", effectSizes, sets: ordered };
        if (design === "UNPAIRED_T_TEST")
          [nodeType, nodeParams] = ["compare-two-groups", { paired: false, gaussian: true, equalVariance: true, ...base }];
        else if (design === "WELCH_T_TEST")
          [nodeType, nodeParams] = ["compare-two-groups", { paired: false, gaussian: true, equalVariance: false, ...base }];
        else if (design === "MANN_WHITNEY_TEST")
          [nodeType, nodeParams] = ["compare-two-groups", { paired: false, gaussian: false, equalVariance: true, ...base }];
        else if (design === "PAIRED_T_TEST")
          [nodeType, nodeParams] = ["compare-two-groups", { paired: true, gaussian: true, equalVariance: true, ...base }];
        else if (design === "WILCOXON_TEST")
          [nodeType, nodeParams] = ["compare-two-groups", { paired: true, gaussian: false, equalVariance: true, ...base }];
      } else if (analysisClass === "ONE_SAMPLE_TESTS") {
        const hypotheticalValue = content.calc?.hypotheticalValue;
        if (typeof hypotheticalValue !== "number" || !Number.isFinite(hypotheticalValue)) {
          report.analysesUnsupported.push(`${name} (ONE_SAMPLE_TESTS — no hypothetical value in the archive)`);
          continue;
        }
        if (design === "ONE_SAMPLE_T_TEST" || design === "WILCOXON_SIGNED_RANK_TEST")
          [nodeType, nodeParams] = [
            "one-sample-t",
            {
              hypotheticalValue,
              tails: "two-sided",
              gaussian: design === "ONE_SAMPLE_T_TEST",
              // ONE_SAMPLE parameters carry no report block, so the
              // generic read above is always false; the runner default
              // is true unless a report block explicitly says false.
              effectSizes: content.report?.effectSizes !== false,
              sets: setNames,
            },
          ];
      } else if (analysisClass === "ONE_WAY_ANOVA") {
        const post = posthocOf("one-way");
        if (design === "ORDINARY_ANOVA")
          [nodeType, nodeParams] = ["anova", { ...post, effectSizes, sets: setNames }];
        else if (design === "BROWN_FORSYTHE_ANOVA" || design === "WELCH_ANOVA") {
          // Prism's Brown-Forsythe/Welch sheet reports both F* and W;
          // Titer's unequal-SD ANOVA reports both too (seq701 parity:
          // F*=32.92 (2,13.87), W=27.80 (2,9.82)).
          [nodeType, nodeParams] = ["anova", { ...post, equalSd: false, effectSizes, sets: setNames }];
        } else if (design === "KRUSKAL_WALLIS_TEST") {
          // Kruskal–Wallis params carry no compared/control design, so a
          // vs-control or selected-pairs design must never widen to Dunn
          // on every pair (a different correction family): warn and
          // import without comparisons, as other inexpressible designs do.
          const hasDesign = (post.compared?.length ?? 0) > 0 || post.control !== undefined;
          const rankPosthoc = !hasDesign && post.posthoc === "dunn" ? "dunn" : "none";
          if (hasDesign)
            warn(
              `the ${post.posthoc} comparisons ${post.control !== undefined ? "against a control" : "on selected pairs"} are not transferred — Kruskal–Wallis imports without comparisons (comparing every pair would change the correction).`,
            );
          else if (post.posthoc !== "none" && post.posthoc !== "dunn")
            warn(`the ${post.posthoc} post-hoc test is not transferred — Kruskal–Wallis imports with Dunn's test or none.`);
          [nodeType, nodeParams] = [
            "kruskal-wallis",
            { posthoc: rankPosthoc, effectSizes: content.report?.effectSizes !== false, sets: setNames },
          ];
        }
      } else {
        // TWO_WAY_ANOVA on a grouped table.
        if (parentEntry?.format !== "grouped") {
          report.analysesUnsupported.push(
            `${name} (TWO_WAY_ANOVA — the source table isn't a grouped table)`,
          );
          continue;
        }
        if (content.options?.includeInteractionTerm === false)
          warn("the no-interaction model is not transferred — Titer's two-way ANOVA includes the interaction.");
        if (design === "ORDINARY_ANOVA") {
          const post = posthocOf("two-way");
          const meansDesign = content.postTests?.pairwiseTests?.meansDesignType ?? "";
          // Prism compares cells by columns within rows (seq701 fixture:
          // COMPARE_CELLS_BY_COLUMNS_WITHIN_ROWS_SINGLE_FAMILY) or by
          // rows within columns; SINGLE_FAMILY corrects every such
          // comparison as one family instead of a family per row/group.
          let posthocTarget = "groups";
          let posthocFamily: string | undefined;
          let mappedPost = post;
          if (post.posthoc !== "none") {
            if (meansDesign.includes("BY_COLUMNS_WITHIN_ROWS")) posthocTarget = "groups";
            else if (meansDesign.includes("BY_ROWS_WITHIN_COLUMNS")) posthocTarget = "rows";
            else {
              warn(
                `the ${meansDesign || "unspecified"} comparison design is not transferred — the ANOVA imports without comparisons.`,
              );
              mappedPost = { posthoc: "none" };
            }
            if (mappedPost.posthoc !== "none" && meansDesign.includes("SINGLE_FAMILY")) {
              if (post.posthoc === "tukey" || post.posthoc === "games-howell" || post.posthoc === "dunnett") {
                warn(
                  `the single-family ${post.posthoc} comparisons are not transferred — the ANOVA imports without comparisons.`,
                );
                mappedPost = { posthoc: "none" };
              } else posthocFamily = "single";
            }
          }
          [nodeType, nodeParams] = [
            "two-way-anova",
            {
              design: "ordinary",
              ...mappedPost,
              posthocTarget,
              ...(posthocFamily ? { posthocFamily } : {}),
              effectSizes,
              sets: setNames,
            },
          ];
        } else if (design === "NONPARAMETRIC_ANOVA" || design === "FRIEDMAN_TEST") {
          if (content.postTests?.type && content.postTests.type !== "NO_TESTS")
            warn("the post-hoc comparisons are not transferred — the non-parametric two-way ANOVA imports without comparisons.");
          [nodeType, nodeParams] = [
            "two-way-anova",
            { design: "nonparametric", posthoc: "none", posthocTarget: "groups", sets: setNames },
          ];
        } else if (design === "REPEATED_MEASURES_BY_ROWS") {
          // Seq963 RM specimen: rows matched (each replicate column a
          // subject measured at every row), full model, Geisser–
          // Greenhouse (assumeSphericity false). Seq963b adds RM
          // post-tests: cells by columns within rows as one family,
          // cells by rows within columns as separate families — the
          // same posthoc mapping as the ordinary design. Titer's
          // repeated-measures two-way is the same split-plot model.
          const post = posthocOf("two-way");
          const meansDesign = content.postTests?.pairwiseTests?.meansDesignType ?? "";
          let posthocTarget = "groups";
          let posthocFamily: string | undefined;
          let mappedPost = post;
          if (post.posthoc !== "none") {
            if (meansDesign.includes("BY_COLUMNS_WITHIN_ROWS")) posthocTarget = "groups";
            else if (meansDesign.includes("BY_ROWS_WITHIN_COLUMNS")) posthocTarget = "rows";
            else {
              warn(
                `the ${meansDesign || "unspecified"} comparison design is not transferred — the ANOVA imports without comparisons.`,
              );
              mappedPost = { posthoc: "none" };
            }
            if (mappedPost.posthoc !== "none" && meansDesign.includes("SINGLE_FAMILY")) {
              if (post.posthoc === "tukey" || post.posthoc === "games-howell" || post.posthoc === "dunnett") {
                warn(
                  `the single-family ${post.posthoc} comparisons are not transferred — the ANOVA imports without comparisons.`,
                );
                mappedPost = { posthoc: "none" };
              } else posthocFamily = "single";
            }
          }
          const rm = content.repeatedMeasures;
          if (rm?.method !== undefined && rm.method !== "OPTIONAL")
            warn(`the repeated-measures method ${rm.method} is not transferred — Titer fits the split-plot model.`);
          if (rm?.dfMethod !== undefined && rm.dfMethod !== "LEGACY")
            warn(`the repeated-measures df method ${rm.dfMethod} is not transferred.`);
          // Sweep 163: the rest of the RM block + factor names were
          // dropped silently. Specimen values (seq963, mirrored by
          // the writer) transfer by construction; anything else is
          // named.
          if (rm?.zeroRandomEffect !== undefined && rm.zeroRandomEffect !== "DO_NOT_OMIT_FROM_MODEL")
            warn(`the repeated-measures zeroRandomEffect ${rm.zeroRandomEffect} is not transferred — Titer does not omit the zero random effect.`);
          if (rm?.useInitialValuesFromGLM !== undefined && rm.useInitialValuesFromGLM !== true)
            warn("the repeated-measures useInitialValuesFromGLM setting is not transferred.");
          if (rm?.removeNonPositiveRandomEffects !== undefined && rm.removeNonPositiveRandomEffects !== false)
            warn("the repeated-measures removeNonPositiveRandomEffects setting is not transferred.");
          const factorNames = content.factorNames;
          if (
            factorNames &&
            ((factorNames.colFactor !== undefined && factorNames.colFactor !== "Column Factor") ||
              (factorNames.rowFactor !== undefined && factorNames.rowFactor !== "Row Factor" && factorNames.rowFactor !== "Time") ||
              (factorNames.matchedFactor !== undefined && factorNames.matchedFactor !== "Subject"))
          )
            warn(
              `the factor names (${[factorNames.colFactor, factorNames.rowFactor, factorNames.matchedFactor].filter((x) => x !== undefined).join(" / ")}) are not transferred — Titer labels the factors itself.`,
            );
          [nodeType, nodeParams] = [
            "two-way-anova",
            {
              design: "repeated-measures",
              ...mappedPost,
              posthocTarget,
              ...(posthocFamily ? { posthocFamily } : {}),
              // Explicit both ways: absent means sphericity assumed in
              // Titer's saved files, Prism's specimen corrects (GG).
              sphericity: rm?.assumeSphericity === true,
              effectSizes,
              sets: setNames,
            },
          ];
        } else if (design === "REPEATED_MEASURES_BY_COLS") {
          // Seq963d specimen: subjects matched across the column
          // groups (replicate k is the same subject in every group),
          // both factors categorical, missing cells kept — Prism's
          // mixed-effects REML model, not the split-plot ANOVA (which
          // drops incomplete subjects). Titer's mixed-effects engine
          // with a categorical repeated factor is that model.
          const rm = content.repeatedMeasures;
          if (rm?.method !== undefined && rm.method !== "OPTIONAL")
            warn(`the repeated-measures method ${rm.method} is not transferred — Titer fits the REML mixed-effects model.`);
          if (rm?.zeroRandomEffect !== undefined && rm.zeroRandomEffect !== "DO_NOT_OMIT_FROM_MODEL")
            warn(`the repeated-measures zeroRandomEffect ${rm.zeroRandomEffect} is not transferred — Titer does not omit the zero random effect.`);
          if (rm?.useInitialValuesFromGLM !== undefined && rm.useInitialValuesFromGLM !== true)
            warn("the repeated-measures useInitialValuesFromGLM setting is not transferred.");
          if (rm?.removeNonPositiveRandomEffects !== undefined && rm.removeNonPositiveRandomEffects !== false)
            warn("the repeated-measures removeNonPositiveRandomEffects setting is not transferred.");
          if (content.postTests?.type && content.postTests.type !== "NO_TESTS")
            warn("the post-hoc comparisons are not transferred — the mixed-effects model imports without comparisons.");
          const dfMethod =
            rm?.dfMethod === "KENWARD_ROGER"
              ? "kenward-roger"
              : rm?.dfMethod === "SATTERTHWAITE"
                ? "satterthwaite"
                : rm?.dfMethod === "LEGACY"
                  ? "legacy"
                  : undefined;
          if (rm?.dfMethod !== undefined && dfMethod === undefined)
            warn(`the repeated-measures df method ${rm.dfMethod} is not transferred — Kenward-Roger is used.`);
          const factorNames = content.factorNames;
          if (
            factorNames?.matchedFactor !== undefined &&
            factorNames.matchedFactor !== "Subject"
          )
            warn(`the matched factor name (${factorNames.matchedFactor}) is not transferred — Titer matches subjects by replicate.`);
          [nodeType, nodeParams] = [
            "mixed-effects",
            {
              randomStructure: "intercept",
              subjectId: "replicate",
              repeatedFactor: "categorical",
              interaction: content.options?.includeInteractionTerm !== false,
              dfMethod: dfMethod ?? "kenward-roger",
              fixedFactors: [
                factorNames?.colFactor || "Group",
                factorNames?.rowFactor || "Row",
              ],
              sets: setNames,
            },
          ];
        }
      }
      if (!nodeType || !nodeParams) {
        report.analysesUnsupported.push(
          `${name} (${analysisClass}${design ? ` ${design}` : ""} — Prism import mapping unavailable)`,
        );
        continue;
      }
      const node: ProjectNode = {
        id: genId("analysis"),
        type: "analysis",
        name,
        parentId,
        analysisType: nodeType,
        analysisParams: nodeParams as AnalysisParams,
      };
      nodes[node.id] = node;
      childOrder[parentId].push(node.id);
      report.analyses.push(name);
      await linkResultGraphDatasets(sheet, analysisUid, parentId, node.id);
    } else if (
      analysisClass === "CONTINGENCY_TABLE" ||
      analysisClass === "CORRELATION" ||
      analysisClass === "MULTIPLE_LINEAR_REGRESSION" ||
      analysisClass === "MULTIPLE_LOGISTIC_REGRESSION"
    ) {
      // Seq 963 remainder: contingency / correlation / multiple linear
      // regression import (the reverse of the writer tranche; shapes
      // from the seq701 Prism 11.2 specimens). Titer recomputes each
      // from the imported table; anything Titer cannot express is
      // named, never silently dropped, and an unmapped method/design
      // is listed unsupported instead of imported wrong.
      const content = params?.content ?? {};
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        if (parentEntry.format === "grouped") return cols[0].split(":")[0];
        return cols.length > 1 ? cols[0].replace(/_MEAN$/, "") : cols[0];
      };
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      if (content.options?.pValueTailType && content.options.pValueTailType !== "P_VALUE_TWO_TAILED")
        warn("the one-tailed P value is not transferred — Titer reports the two-tailed P value.");
      // Sets subset (sweep 161): the sheet's input datasets, resolved
      // to the names params.sets selects by. An unresolved input, a
      // duplicated input, or another dataset in the table sharing an
      // input's title (Titer selects by name and cannot tell them
      // apart) is unsupported — never widened to the whole table.
      const inputNames = inputs.map((ds) => setNameOf(inputDatasetUid(ds)));
      const tableSetNames963 = (parentEntry?.datasetUids ?? [])
        .map((uid) => setNameOf(uid))
        .filter((n): n is string => n !== undefined);
      const setsProblem963 = (min: number): string | undefined => {
        if (inputs.length < min)
          return `fewer than ${min} input datasets in the archive`;
        if (inputNames.some((n) => n === undefined))
          return "an input dataset has no imported columns";
        const names = inputNames as string[];
        if (new Set(names).size !== names.length)
          return "two input datasets resolve to the same data set";
        const ambiguous = names.find((n) => tableSetNames963.filter((m) => m === n).length > 1);
        if (ambiguous !== undefined)
          return `another dataset in the table shares the title “${ambiguous}”; Titer selects data sets by name and cannot tell them apart`;
        return undefined;
      };
      let nodeType: AnalysisType | undefined;
      let nodeParams: Record<string, unknown> | undefined;
      if (analysisClass === "CONTINGENCY_TABLE") {
        const method = content.calc?.method ?? "";
        // Seq963 specimens add Yates (2×2) and chi-square-for-trend
        // (≥3 ordered rows × 2) — both are Titer contingency tests.
        const test =
          method === "FISHER_EXACT_TEST"
            ? "fisher"
            : method === "CHI_SQUARE_TEST"
              ? "chi-square"
              : method === "YATES_CONTINUITY_CORRECTED_CHI_SQUARE_TEST"
                ? "yates"
                : method === "CHI_SQUARE_TEST_FOR_TREND"
                  ? "trend"
                  : undefined;
        if (parentEntry?.format !== "contingency") {
          report.analysesUnsupported.push(
            `${name} (CONTINGENCY_TABLE — the source table isn't a contingency table)`,
          );
          continue;
        }
        if (!test) {
          report.analysesUnsupported.push(
            `${name} (CONTINGENCY_TABLE ${method || "unknown method"} — Prism import mapping unavailable)`,
          );
          continue;
        }
        const problem = setsProblem963(2);
        if (problem) {
          report.analysesUnsupported.push(`${name} (CONTINGENCY_TABLE — ${problem})`);
          continue;
        }
        const sets = inputNames as string[];
        // Effective shape from the imported table (complete rows ×
        // data-bearing chosen columns), as the runner builds it.
        const parentData = nodes[parentId]?.data;
        const chosenCols = inputs
          .flatMap((ds) => parentEntry?.datasetColumns[inputDatasetUid(ds) ?? ""] ?? [])
          .map((n) => parentData?.columns.indexOf(n) ?? -1)
          .filter((c) => c >= 1);
        // Sweep 162: mirror the runner exactly — an excluded cell
        // reads as blank (dataset.ts) and parseCell decides what a
        // number is (Number() also accepts "0x10", which the runner
        // reads as text). Excluded-blind, a struck-through count
        // made the shape 2 × 2 here while the runner saw 1 complete
        // row, so the extras warnings below named the wrong losses.
        const excludedCells = new Set(parentData?.excluded ?? []);
        const cellUsable = (r: number, c: number) =>
          !excludedCells.has(`${r},${c}`) && parseCell(parentData?.rows[r]?.[c] ?? null) !== null;
        const dataCols = chosenCols.filter((c) =>
          (parentData?.rows ?? []).some((_, r) => cellUsable(r, c)),
        );
        const completeRows = (parentData?.rows ?? []).filter(
          (_, r) => dataCols.length > 0 && dataCols.every((c) => cellUsable(r, c)),
        ).length;
        const is2x2 = completeRows === 2 && dataCols.length === 2;
        const odds = content.calc?.oddsRatio;
        const baptistaPike = odds?.calculate === true && odds?.ciMethod === "CI_ODDS_RATIO_METHOD_BAPTISTA_PIKE";
        if (odds?.calculate === true && !baptistaPike)
          warn("the odds-ratio confidence interval method is not transferred — Titer reports Fisher's conditional interval.");
        // Extras (sweep 161): on a 2 × 2 the runner always reports the
        // relative risk, difference of risks and proportions
        // (sensitivity/specificity/predictive values), so Prism
        // calculating them is transferred, not a loss to warn about.
        // Off a 2 × 2 the runner reports none of them. The odds ratio
        // is likewise always reported on a 2 × 2 — there is no param
        // disabling it, so calculate:false is named as widening.
        if (!is2x2) {
          if (content.calc?.relativeRisk?.calculate === true)
            warn("the relative-risk calculation is not transferred — Titer reports it on a 2 × 2 table only.");
          if (content.calc?.differenceBetweenProportions?.calculate === true)
            warn("the difference-between-proportions calculation is not transferred — Titer reports it on a 2 × 2 table only.");
          if (content.calc?.proportions?.calculate === true)
            warn("the proportions calculation is not transferred — Titer reports proportions on a 2 × 2 table only.");
        } else if (odds?.calculate === false) {
          warn("the odds ratio is always reported by Titer on a 2 × 2 table — Prism did not calculate it, and there is no setting to hide it.");
        }
        const trendShape =
          (completeRows >= 3 && dataCols.length === 2) || (completeRows === 2 && dataCols.length >= 3);
        // Sweep 163: the transposed 2 × k trend orientation was
        // never observed in Prism (specimen 3 × 2; MANIFEST: trend
        // requires ≥3 rows). Import keeps it (the runner computes
        // it), named — writing it back registers instead.
        if (test === "trend" && completeRows === 2 && dataCols.length >= 3)
          warn(
            `the trend test's transposed 2 × ${dataCols.length} orientation was not observed in Prism (the captured shape is 3 or more rows by 2 columns) — it imports, but writing it back to .prism registers it instead of writing that orientation.`,
          );
        if ((test === "yates" && !is2x2) || (test === "trend" && !trendShape)) {
          report.analysesUnsupported.push(
            `${name} (CONTINGENCY_TABLE ${method} — the effective ${completeRows} × ${dataCols.length} table does not fit the test)`,
          );
          continue;
        }
        const association = content.calc?.associationMeasures?.calculate === true;
        [nodeType, nodeParams] = [
          "chi-square",
          {
            test,
            // Prism choosing the trend test is the ordering
            // confirmation Titer's runner gates on.
            ...(test === "trend" ? { trendOrdered: true } : {}),
            ...(baptistaPike ? { oddsRatio: "baptista-pike" } : {}),
            // Always emit the bool (sweep 161): associationMeasures
            // off means effect-size CIs off, and the runner default
            // is on — omitting it would turn them back on.
            effectSizes: association,
            sets,
          },
        ];
      } else if (analysisClass === "CORRELATION") {
        // PARAMETRIC is Pearson; NONPARAMETRIC is Spearman (seq963
        // specimen — Prism's dialog offers those two only; Kendall
        // does not exist in Prism 11.2, so it is Titer-only and
        // registers on write, never imports).
        const corrMethod =
          content.experimentalDesign === "PARAMETRIC"
            ? "pearson"
            : content.experimentalDesign === "NONPARAMETRIC"
              ? "spearman"
              : undefined;
        if (!corrMethod) {
          report.analysesUnsupported.push(
            `${name} (CORRELATION ${content.experimentalDesign ?? "unknown design"} — Prism import mapping unavailable)`,
          );
          continue;
        }
        // Semantics (sweep 161 + seq963): an ALL_VS_ALL sheet over
        // multivariable or column datasets is Titer's
        // correlation-matrix type, not plain correlation (whose
        // runner defaults to X vs every Y); over an XY table's Y
        // datasets it is plain correlation's matrix mode. The
        // Spearman specimen is CONTROL_VS_ALL on a column table
        // (control X against Y and Z): Titer's matrix also reports
        // the pairs not involving the control, which is named, never
        // silent. Any other pairwise design, or another table
        // format, is unsupported instead of imported wrong.
        const pairwiseType = content.pairwiseDesign?.type;
        if (pairwiseType !== "ALL_VS_ALL" && pairwiseType !== "CONTROL_VS_ALL") {
          report.analysesUnsupported.push(
            `${name} (CORRELATION ${pairwiseType ?? "no pairwise design"} — only the ALL_VS_ALL and CONTROL_VS_ALL designs are transferred)`,
          );
          continue;
        }
        if (pairwiseType === "CONTROL_VS_ALL") {
          const control = setNameOf(content.pairwiseDesign?.controlID?.col?.uid);
          if (!control || !(inputNames as (string | undefined)[]).includes(control)) {
            report.analysesUnsupported.push(
              `${name} (CORRELATION CONTROL_VS_ALL — the control dataset is not among the sheet's input datasets)`,
            );
            continue;
          }
          const extraPairs = ((inputNames.length - 1) * (inputNames.length - 2)) / 2;
          if (extraPairs > 0)
            warn(
              `Prism correlated “${control}” against each other data set only — Titer's correlation matrix also reports the ${extraPairs} pair${extraPairs === 1 ? "" : "s"} not involving “${control}”.`,
            );
        }
        if (content.options?.excludeIncompleteRows === true)
          warn("excluding incomplete rows is not transferred — Titer's correlation matrix uses pairwise-complete rows.");
        const confidenceLevel = content.options?.confidenceLevel;
        if (typeof confidenceLevel === "number" && Number.isFinite(confidenceLevel) && confidenceLevel !== 95)
          warn(`the ${confidenceLevel}% confidence level is not transferred — Titer reports 95% confidence intervals.`);
        if (parentEntry?.format === "multivariable" || parentEntry?.format === "column") {
          const problem = setsProblem963(2);
          if (problem) {
            report.analysesUnsupported.push(`${name} (CORRELATION — ${problem})`);
            continue;
          }
          [nodeType, nodeParams] = ["correlation-matrix", { method: corrMethod, sets: inputNames as string[] }];
        } else if (parentEntry?.format === "xy") {
          if (pairwiseType !== "ALL_VS_ALL") {
            report.analysesUnsupported.push(
              `${name} (CORRELATION ${pairwiseType} — on an XY table only the ALL_VS_ALL matrix design is transferred)`,
            );
            continue;
          }
          const problem = setsProblem963(2);
          if (problem) {
            report.analysesUnsupported.push(`${name} (CORRELATION — ${problem})`);
            continue;
          }
          // A subset of the Y datasets cannot be scoped by sets: sets
          // would drop the X column the XY runner splits on. Only a
          // matrix over every Y dataset transfers.
          const names = inputNames as string[];
          if (names.length !== tableSetNames963.length || names.some((n) => !tableSetNames963.includes(n))) {
            report.analysesUnsupported.push(
              `${name} (CORRELATION — the matrix covers a subset of the Y data sets, which Titer cannot scope on an XY table)`,
            );
            continue;
          }
          [nodeType, nodeParams] = ["correlation", { method: corrMethod, mode: "matrix" }];
        } else {
          report.analysesUnsupported.push(
            `${name} (CORRELATION — the source table is ${parentEntry?.format ?? "unknown"}, not multivariable, column or XY)`,
          );
          continue;
        }
      } else {
        // Multiple logistic (seq963d specimen, Dec 25 2026): same
        // model shape as MLR minus regressionType/weighting, plus
        // outcome0/outcome1 values and a confidence block.
        const isLogistic963 = analysisClass === "MULTIPLE_LOGISTIC_REGRESSION";
        const model = content.model;
        const dependentUid = model?.dependentVariable?.col?.uid;
        const dependent = setNameOf(dependentUid);
        const predictors: string[] = [];
        const predictorUids: (string | undefined)[] = [];
        // Sweep 162: the FIRST (most specific) reason wins — later
        // checks never overwrite it. Before, a bare sheet (no model
        // at all) reported "the model has no intercept" because the
        // intercept check ran last over an empty component list.
        let expressible = true;
        let unsupportedReason: string | undefined;
        const fail = (reason: string) => {
          expressible = false;
          unsupportedReason ??= reason;
        };
        if (!model) fail("the analysis carries no regression model in the archive");
        else if (!dependentUid) fail("the model names no dependent variable");
        else if (dependent === undefined)
          fail("the model's dependent variable has no imported columns");
        // Parent-format guard (sweep 162), like contingency and
        // correlation above: MLR is a multivariable analysis (the
        // specimen shape; the writer registers it off any other
        // format). Unguarded, a grouped-table MLR imported with
        // setNameOf's stripped names ("Control" for "Control:Y1" /
        // "Control:Mean") — columns that do not exist. A missing
        // model/dependent is named first, above: it is the more
        // specific reason even on the wrong table shape.
        // Logistic exception (seq963d): Prism runs multiple logistic
        // regression on a Column-format table too (the captured
        // specimen's table is format "column"), so that shape
        // imports; MLR stays multivariable-only (its specimen shape).
        if (
          parentEntry?.format !== "multivariable" &&
          !(isLogistic963 && parentEntry?.format === "column")
        ) {
          report.analysesUnsupported.push(
            `${name} (${analysisClass} — ${unsupportedReason ?? `the source table is ${parentEntry?.format ?? "unknown"}, not a multivariable table`})`,
          );
          continue;
        }
        if (!isLogistic963 && model && model.regressionType !== "LS")
          fail(
            model.regressionType
              ? `the model's regression type is ${model.regressionType} — only LS (least squares) is transferred`
              : "the model names no regression type — only LS (least squares) is transferred",
          );
        if (!isLogistic963 && model?.weighting?.type && model.weighting.type !== "NO_WEIGHTING")
          fail(`the model is weighted (${model.weighting.type}) — weighted multiple regression is not transferred`);
        // Exactly one INTERCEPT component (sweep 161): zero is a
        // no-intercept model Titer cannot express (its runner always
        // fits an intercept), two is not a model at all.
        const components = model?.modelDef ?? [];
        const intercepts = components.filter((c) => c.componentType === "INTERCEPT");
        if (intercepts.length !== 1 || (intercepts[0]?.variables?.length ?? 0) !== 0) {
          fail(
            intercepts.length === 0
              ? "the model has no intercept — Titer's multiple regression always fits an intercept"
              : "the model does not have exactly one intercept component",
          );
        }
        for (const component of components) {
          if (component.componentType === "INTERCEPT") continue;
          if (component.componentType !== "ADDITIVE" || component.variables?.length !== 1) {
            fail(
              `a model component is ${component.componentType ?? "unnamed"} with ${component.variables?.length ?? 0} variable(s) — only single-variable additive terms are transferred`,
            );
            continue;
          }
          const predictorUid = component.variables[0]?.col?.uid;
          const predictor = setNameOf(predictorUid);
          if (!predictor) fail("a predictor in the model has no imported columns");
          else if (predictor === dependent)
            fail(`predictor “${predictor}” is also the dependent variable`);
          else {
            predictors.push(predictor);
            predictorUids.push(predictorUid);
          }
        }
        if (new Set(predictors).size !== predictors.length)
          fail("a predictor appears more than once in the model");
        // variableInfo types (sweep 161): only CONTINUOUS was
        // observed; a categorical/label dependent or predictor is
        // unsupported by name instead of imported as continuous.
        const typeByUid = new Map<string, string>();
        for (const info of model?.variableInfo ?? []) {
          const uid = info.variable?.col?.uid;
          if (uid && info.variableType) typeByUid.set(uid, info.variableType);
        }
        const nonContinuous: [string | undefined, string | undefined][] = [
          [dependent, dependentUid],
          ...predictors.map((p, i): [string, string | undefined] => [p, predictorUids[i]]),
        ];
        for (const [varName, uid] of nonContinuous) {
          if (!varName) continue;
          const type = uid ? typeByUid.get(uid) : undefined;
          if (type !== undefined && type !== "CONTINUOUS")
            fail(`variable “${varName}” is ${type} — only CONTINUOUS variables are transferred`);
        }
        if (!expressible || predictors.length === 0) {
          report.analysesUnsupported.push(
            `${name} (${analysisClass} — ${unsupportedReason ?? "the model has no predictors"})`,
          );
          continue;
        }
        // Sets from the sheet inputs when present (dup/unresolved
        // guard); a sheet with no inputs scopes to the model itself.
        let sets: string[];
        if (inputs.length > 0) {
          const problem = setsProblem963(1);
          if (problem) {
            report.analysesUnsupported.push(`${name} (${analysisClass} — ${problem})`);
            continue;
          }
          sets = inputNames as string[];
          if (!sets.includes(dependent!) || predictors.some((p) => !sets.includes(p))) {
            report.analysesUnsupported.push(
              `${name} (${analysisClass} — a model variable is not among the sheet's input datasets)`,
            );
            continue;
          }
        } else {
          sets = [dependent!, ...predictors];
        }
        if (isLogistic963) {
          const o0 = (model as { outcome0?: { value?: string } } | undefined)?.outcome0?.value;
          const o1 = (model as { outcome1?: { value?: string } } | undefined)?.outcome1?.value;
          if ((o0 !== undefined && o0 !== "0") || (o1 !== undefined && o1 !== "1")) {
            report.analysesUnsupported.push(
              `${name} (MULTIPLE_LOGISTIC_REGRESSION — outcome values are ${o0 ?? "?"} / ${o1 ?? "?"}, not 0 / 1; Titer's multiple logistic regression reads a 0/1 outcome)`,
            );
            continue;
          }
          const ci = content.confidence?.ciMethod;
          // CI level/method and model-comparison settings were dropped
          // silently, importing as Wald/95% (E5) — warn like the
          // nonlinear and correlation branches do.
          if (ci !== undefined && ci !== "PROFILE_LIKELIHOOD" && ci !== "WALD")
            warn(`the ${ci} confidence intervals are not transferred — Titer reports Wald intervals.`);
          const logisticConfidenceLevel = content.confidence?.confidenceLevel;
          if (
            typeof logisticConfidenceLevel === "number" &&
            Number.isFinite(logisticConfidenceLevel) &&
            Math.abs(logisticConfidenceLevel - 95) > 1e-9
          )
            warn(`the ${logisticConfidenceLevel}% confidence level is not transferred — Titer reports 95% confidence intervals.`);
          if (content.confidence?.calcCI === false)
            warn("confidence intervals were not calculated in Prism — Titer calculates 95% confidence intervals.");
          const comparisonMethod = content.modelComparison?.method;
          if (comparisonMethod !== undefined && comparisonMethod !== "NO")
            warn(`the ${comparisonMethod} model-comparison test is not transferred.`);
          [nodeType, nodeParams] = [
            "multiple-logistic-regression",
            {
              dependent,
              predictors,
              sets,
              ...(ci === "PROFILE_LIKELIHOOD" ? { ciMethod: "profile" as const } : {}),
            },
          ];
        } else {
          [nodeType, nodeParams] = ["multiple-regression", { dependent, predictors, sets }];
        }
      }
      const node: ProjectNode = {
        id: genId("analysis"),
        type: "analysis",
        name,
        parentId,
        analysisType: nodeType,
        analysisParams: nodeParams as AnalysisParams,
      };
      nodes[node.id] = node;
      childOrder[parentId].push(node.id);
      report.analyses.push(name);
      await linkResultGraphDatasets(sheet, analysisUid, parentId, node.id);
    } else if (analysisClass === "NESTED_T_TEST" || analysisClass === "ONE_WAY_NESTED_ANOVA") {
      // Seq963b specimens: nested t (swapDirection true = second −
      // first, Kenward-Roger, zero random effect restricted) and
      // nested one-way ANOVA (Šídák all-vs-all) on a nested table.
      // The table itself imports as Column (Group_1 subcolumns);
      // the analysis maps with its sets and the convert-back
      // warning already on the table says how to regroup it.
      const content = params?.content ?? {};
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        return cols[0].replace(/_\d+$/, "");
      };
      const setNames = inputs.map((ds) => setNameOf(inputDatasetUid(ds)));
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      if (
        parentEntry?.format !== "nested" ||
        // Sweep 167: a nested t test is exactly two groups — `< 2`
        // let a 3-group sheet import with all three sets on a
        // two-group test.
        (analysisClass === "NESTED_T_TEST" ? inputs.length !== 2 : inputs.length < 3) ||
        setNames.some((n) => n === undefined) ||
        new Set(setNames).size !== setNames.length
      ) {
        report.analysesUnsupported.push(
          `${name} (${analysisClass} — the source table is ${parentEntry?.format ?? "unknown"}, not a nested table with ${analysisClass === "NESTED_T_TEST" ? "exactly 2" : "3+"} named groups; seq963b shape)`,
        );
        continue;
      }
      if (content.options?.dfMethod !== undefined && content.options.dfMethod !== "KENWARD_ROGER")
        warn(`the ${content.options.dfMethod} df method is not transferred — Titer's nested test uses the subcolumn-means model.`);
      if (
        content.options?.zeroRandomEffect !== undefined &&
        content.options.zeroRandomEffect !== "DO_NOT_OMIT_FROM_MODEL"
      )
        warn(`zeroRandomEffect ${content.options.zeroRandomEffect} is not transferred.`);
      warn(
        "the nested table imported as Column — convert it back with Table ▸ Convert Imported Nested Table… before running this analysis, or Titer cannot see the nesting.",
      );
      let nodeType: AnalysisType;
      let nodeParams: Record<string, unknown>;
      if (analysisClass === "NESTED_T_TEST") {
        // swapDirection true (Prism default/specimen): difference is
        // second − first, Titer's nested t order. False flips it.
        const ordered =
          content.options?.swapDirection === false ? [setNames[1], setNames[0]] : setNames;
        if (content.options?.swapDirection === false)
          warn("Prism's difference direction (first − second) is kept by reversing the set order.");
        const level = content.options?.significanceLevel;
        if (typeof level === "number" && Number.isFinite(level) && Math.abs(level - 0.05) > 1e-12)
          warn(`Prism's significance level ${level} is not transferred — Titer reports 95% confidence intervals.`);
        nodeType = "nested-t-test";
        nodeParams = { sets: ordered };
      } else {
        const pt = content.postTests;
        let posthoc = "none";
        let control: string | undefined;
        if (pt && pt.type !== "NO_TESTS" && pt.type !== undefined) {
          const mc = pt.pairwiseTests?.multipleComparisons;
          const mapped: Record<string, string> = {
            TUKEY: "tukey",
            BONFERRONI: "bonferroni",
            BONFERRONI_SIDAK: "sidak",
            SIDAK: "sidak",
            HOLM_SIDAK: "holm-sidak",
            DUNNETT: "dunnett",
            GAMES_HOWELL: "games-howell",
          };
          if (mc?.type === "FDR") {
            const methods: Record<string, string> = {
              BENJAMINI_HOCHBERG: "bh",
              BENJAMINI_KRIEGER_YEKUTIELI: "bky",
              BENJAMINI_YEKUTIELI: "by",
            };
            const fdrMethod = methods[mc.fdr?.test ?? ""];
            const lvl = mc.fdr?.options?.discoveryLevel;
            const fdrQ = typeof lvl === "number" && Number.isFinite(lvl) ? (lvl <= 1 ? lvl * 100 : lvl) : undefined;
            if (fdrMethod && fdrQ !== undefined && fdrQ >= 0.01 && fdrQ <= 50) {
              posthoc = "fdr";
              nodeParams = { posthoc, fdrMethod, fdrQ, sets: setNames };
            } else {
              warn("the FDR approach is not transferred — the nested ANOVA imports without comparisons.");
              nodeParams = { posthoc: "none", sets: setNames };
            }
          } else if (mc?.type === "NO_CORRECTION") {
            posthoc = "lsd";
            nodeParams = { posthoc, sets: setNames };
          } else if (mc?.statistical?.test && mapped[mc.statistical.test]) {
            posthoc = mapped[mc.statistical.test];
            nodeParams = { posthoc, sets: setNames };
          } else {
            warn(
              `the ${mc?.statistical?.test || "multiple-comparisons"} post-hoc test is not transferred — the nested ANOVA imports without comparisons.`,
            );
            nodeParams = { posthoc: "none", sets: setNames };
          }
          const designType = pt.pairwiseTests?.pairwiseDesign?.type;
          if (posthoc !== "none" && designType === "ALL_VS_CONTROL") {
            control = setNameOf(pt.pairwiseTests?.pairwiseDesign?.controlID?.col?.uid);
            if (control && (setNames as string[]).includes(control)) {
              nodeParams = { ...nodeParams!, comparisonScope: "control", control };
            } else {
              warn("the control comparison is not transferred — the nested ANOVA imports without comparisons.");
              nodeParams = { posthoc: "none", sets: setNames };
            }
          } else if (posthoc !== "none" && designType && designType !== "ALL_VS_ALL") {
            warn("the selected-pairs comparison list is not transferred — the nested ANOVA imports without comparisons.");
            nodeParams = { posthoc: "none", sets: setNames };
          }
        } else {
          nodeParams = { posthoc: "none", sets: setNames };
        }
        nodeType = "nested-anova";
      }
      const node: ProjectNode = {
        id: genId("analysis"),
        type: "analysis",
        name,
        parentId,
        analysisType: nodeType,
        analysisParams: nodeParams as AnalysisParams,
      };
      nodes[node.id] = node;
      childOrder[parentId].push(node.id);
      report.analyses.push(name);
    } else if (analysisClass === "DESCRIPTIVE_STATISTICS" || analysisClass === "ROC_CURVE") {
      // Seq963 specimens (real Prism 11.2, synthetic tables):
      // descriptive statistics on a column table (defaults Mean/SD/
      // SEM + min/max/range; all-options adds the other calc
      // booleans, handleReplicatesAs AVERAGE, percentile 90, CI 95),
      // and ROC as Control-vs-Patient score columns — not a
      // truth/score pair, so import re-joins the two score columns
      // into Titer's truth/score model (the writer splits back).
      // Anything outside the captured shapes is named unsupported,
      // never silently dropped (the base importer already named
      // these classes in analysesUnsupported; now they map).
      const content = params?.content ?? {};
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        if (parentEntry.format === "grouped") return cols[0].split(":")[0];
        return cols.length > 1 ? cols[0].replace(/_MEAN$/, "") : cols[0];
      };
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      // Seq963b: descriptive sits on grouped/XY/nested tables too
      // (same shape, handleReplicatesAs variants); ROC was captured
      // on a grouped table (replicates averaged per row) as well as
      // column. Other formats register named.
      const formatOk963b =
        analysisClass === "DESCRIPTIVE_STATISTICS"
          ? ["column", "grouped", "xy", "nested"].includes(parentEntry?.format ?? "")
          : ["column", "grouped"].includes(parentEntry?.format ?? "");
      if (!formatOk963b) {
        report.analysesUnsupported.push(
          `${name} (${analysisClass} — the source table is ${parentEntry?.format ?? "unknown"}; captured shapes are ${analysisClass === "DESCRIPTIVE_STATISTICS" ? "column, grouped, XY and nested" : "column and grouped"} tables, seq963b)`,
        );
        continue;
      }
      if (analysisClass === "DESCRIPTIVE_STATISTICS") {
        // Sweep 167: on XY/nested tables a replicate dataset's
        // subcolumns are separate Titer columns (Alpha_1, Alpha_2)
        // and separate data sets — naming only the first subcolumn
        // (setNameOf) dropped every other replicate from the
        // descriptives. Expand an input dataset to ALL its
        // subcolumns there. Grouped already names the group (which
        // covers every subcolumn), a summary dataset names its
        // summarized set (Alpha from Alpha_MEAN/SD/N), and a column
        // dataset is itself.
        const expandedNamesOf = (uid: string | undefined): string[] | undefined => {
          if (!uid || !parentEntry) return undefined;
          const cols = parentEntry.datasetColumns[uid];
          if (!cols?.length) return undefined;
          if (parentEntry.format === "grouped") return [cols[0].split(":")[0]];
          if (cols.length > 1 && cols[0].endsWith("_MEAN")) return [cols[0].replace(/_MEAN$/, "")];
          return [...cols];
        };
        const inputExpanded = inputs.map((ds) => expandedNamesOf(inputDatasetUid(ds)));
        const inputNames = inputExpanded.flatMap((names) => names ?? [undefined]);
        const inputUids = new Set(inputs.map((ds) => inputDatasetUid(ds)));
        const otherNames = new Set(
          (parentEntry?.datasetUids ?? [])
            .filter((uid) => !inputUids.has(uid))
            .flatMap((uid) => expandedNamesOf(uid) ?? []),
        );
        const ambiguous = (inputNames as (string | undefined)[]).find(
          (n) => n !== undefined && otherNames.has(n),
        );
        // Sweep 163: a replicates/summary input dataset (more
        // than one subcolumn) is unsupported by name, mirroring
        // the writer — unguarded, its subcolumns pooled silently
        // into the descriptive sets.
        const replicateInput = parentEntry?.format === "column" ? inputs.find(
          (ds) => (parentEntry?.datasetColumns[inputDatasetUid(ds) ?? ""] ?? []).length > 1,
        ) : undefined;
        if (replicateInput) {
          report.analysesUnsupported.push(
            `${name} (DESCRIPTIVE_STATISTICS — dataset “${setNameOf(inputDatasetUid(replicateInput)) ?? "unnamed"}” is a replicates/summary dataset with ${(parentEntry?.datasetColumns[inputDatasetUid(replicateInput) ?? ""] ?? []).length} subcolumns — only single-column datasets were captured)`,
          );
          continue;
        }
        if (
          inputs.length < 1 ||
          inputNames.some((n) => n === undefined) ||
          new Set(inputNames).size !== inputNames.length ||
          ambiguous !== undefined
        ) {
          report.analysesUnsupported.push(
            `${name} (DESCRIPTIVE_STATISTICS — ${inputs.length < 1 ? "no input datasets in the archive" : ambiguous !== undefined ? `another dataset in the table shares the title “${ambiguous}”; Titer selects data sets by name and cannot tell them apart` : "an input dataset has no imported columns or resolves twice"})`,
          );
          continue;
        }
        const handleReplicates = content.data?.handleReplicatesAs;
        if (handleReplicates !== undefined && !["AVERAGE", "SUB_COLUMN", "COLUMN"].includes(handleReplicates))
          warn(`handleReplicatesAs ${handleReplicates} is not transferred.`);
        else if (parentEntry?.format !== "column" && handleReplicates === "AVERAGE")
          warn(
            "Prism averaged the replicates in each row before computing descriptives (handleReplicatesAs AVERAGE) — Titer reports each subcolumn separately, so its values can differ from Prism's row-mean descriptives.",
          );
        else if (parentEntry?.format !== "column" && handleReplicates === "COLUMN")
          warn(
            "Prism pooled every subcolumn value into one set per data set (handleReplicatesAs COLUMN) — Titer reports each subcolumn separately, so its values can differ from Prism's pooled descriptives.",
          );
        const calc = content.calc ?? {};
        // Titer always reports its full set (N, mean, SD, SEM, median,
        // 95% CI of the mean, min/max/range, quartiles, CV, geometric
        // mean, sum, skewness, kurtosis). Prism calc options Titer
        // does not compute are named; options Prism left off that
        // Titer reports anyway are named as widening.
        const notComputed: [boolean | undefined, string][] = [
          [calc.medianCI, "the CI of the median"],
          [calc.percentiles, `the ${content.options?.percentileLevel ?? 90}th percentile`],
          [calc.geometricMeanCI, "the CI of the geometric mean"],
          // Sweep 163: Prism's geometric-mean option also reports
          // the geometric SD factor; Titer computes neither it nor
          // the CI — name the factor too.
          [calc.geometricMean, "the geometric SD factor"],
          [calc.harmonicMean, "the harmonic mean"],
          [calc.harmonicMeanCI, "the CI of the harmonic mean"],
          [calc.quadraticMean, "the quadratic mean"],
          [calc.quadraticMeanCI, "the CI of the quadratic mean"],
        ];
        const missing = notComputed.filter(([on]) => on === true).map(([, label]) => label);
        if (missing.length)
          warn(`${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not transferred — Titer's descriptive statistics do not compute ${missing.length === 1 ? "it" : "them"}.`);
        const widened: [boolean | undefined, string][] = [
          [calc.sum, "sum"],
          [calc.mean, "mean/SD/SEM"],
          [calc.meanCI, "95% CI of the mean"],
          [calc.coefficientOfVariation, "coefficient of variation"],
          [calc.skewnessAndKurtosis, "skewness and kurtosis"],
          [calc.minMaxRange, "minimum/maximum/range"],
          [calc.median, "median and quartiles"],
          [calc.geometricMean, "geometric mean"],
        ];
        const extra = widened.filter(([on]) => on === false).map(([, label]) => label);
        if (extra.length)
          warn(`Titer always reports its full descriptive set, including ${extra.join(", ")}, which Prism did not calculate.`);
        const confidenceLevel = content.options?.confidenceLevel;
        if (typeof confidenceLevel === "number" && Number.isFinite(confidenceLevel) && confidenceLevel !== 95)
          warn(`the ${confidenceLevel}% confidence level is not transferred — Titer reports 95% confidence intervals.`);
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId,
          analysisType: "descriptive-statistics",
          analysisParams: { sets: inputNames as string[] } as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(name);
      } else {
        // ROC_CURVE: controlID/patientID name the two score datasets.
        const controlUid = content.data?.controlID?.col?.uid;
        const patientUid = content.data?.patientID?.col?.uid;
        const controlTitle = setNameOf(controlUid);
        const patientTitle = setNameOf(patientUid);
        const inputUids = inputs.map((ds) => inputDatasetUid(ds));
        if (
          !controlUid || !patientUid || controlUid === patientUid ||
          !controlTitle || !patientTitle || controlTitle === patientTitle ||
          !inputUids.includes(controlUid) || !inputUids.includes(patientUid)
        ) {
          report.analysesUnsupported.push(
            `${name} (ROC_CURVE — the control/patient datasets are missing, identical, or not among the sheet's input datasets)`,
          );
          continue;
        }
        // Sweep 163: a replicates/summary control or patient
        // dataset is unsupported by name, mirroring the writer —
        // unguarded, scoresOf read only subcolumn [0] and dropped
        // the replicate scores silently.
        const replicateRoc = parentEntry?.format === "column" ? [controlUid, patientUid].find(
          (uid) => (parentEntry?.datasetColumns[uid] ?? []).length > 1,
        ) : undefined;
        if (replicateRoc) {
          report.analysesUnsupported.push(
            `${name} (ROC_CURVE — dataset “${setNameOf(replicateRoc) ?? "unnamed"}” is a replicates/summary dataset with ${(parentEntry?.datasetColumns[replicateRoc] ?? []).length} subcolumns — only single-column score datasets were captured)`,
          );
          continue;
        }
        const parentData = nodes[parentId]?.data;
        const excluded = new Set(parentData?.excluded ?? []);
        const scoresOf = (uid: string): { values: string[]; dropped: number; text: boolean } => {
          // Seq963b grouped ROC: Prism averages the replicates in
          // each row into one score per row (specimen AUC 0.7500 =
          // row means 10/15/18/22 vs 13/20/27/31). A column dataset
          // has one subcolumn, so this is the same reading there.
          const cols = parentEntry?.datasetColumnIndexes?.[uid] ?? [];
          const values: string[] = [];
          let dropped = 0;
          let text = false;
          if (cols.length === 0 || !parentData) return { values, dropped, text: true };
          parentData.rows.forEach((row, r) => {
            const nums: number[] = [];
            for (const col of cols) {
              const v = row[col + 1];
              if (v === null || v === undefined || String(v).trim() === "" || excluded.has(`${r},${col + 1}`)) {
                if (v !== null && v !== undefined && String(v).trim() !== "") dropped++;
                continue;
              }
              const parsed = parseCell(String(v));
              if (parsed === null) text = true;
              else nums.push(parsed);
            }
            // parseCell, as the runner reads scores (sweep 163):
            // Number() also accepts "0x10" as 16, which the runner
            // drops as text. Grouped replicates row-mean (seq963b).
            if (nums.length) values.push(String(nums.reduce((a, b) => a + b, 0) / nums.length));
          });
          return { values, dropped, text };
        };
        const control = scoresOf(controlUid);
        const patient = scoresOf(patientUid);
        if (control.text || patient.text || control.values.length < 1 || patient.values.length < 1) {
          report.analysesUnsupported.push(
            `${name} (ROC_CURVE — a control/patient dataset holds text or no scores)`,
          );
          continue;
        }
        if (control.dropped + patient.dropped > 0)
          warn(`${control.dropped + patient.dropped} excluded score${control.dropped + patient.dropped === 1 ? "" : "s"} left out of the re-joined truth/score table.`);
        // Prism orients the curve (swapped specimen: AUC still
        // 0.9306 with the roles reversed), so the positive class is
        // whichever scores higher — named when that flips the
        // patient dataset's role, or Titer would report 1 − AUC.
        const aucOf = (pos: string[], neg: string[]) =>
          pos.reduce(
            (sum, p) =>
              sum +
              neg.reduce(
                (s2, q) =>
                  s2 + ((parseCell(p) ?? NaN) > (parseCell(q) ?? NaN) ? 1 : parseCell(p) === parseCell(q) ? 0.5 : 0),
                0,
              ),
            0,
          ) / (pos.length * neg.length);
        let positiveTitle = patientTitle;
        if (aucOf(patient.values, control.values) < 0.5) {
          positiveTitle = controlTitle;
          warn(
            `Prism orients the ROC curve so the AUC is at least 0.5 — “${controlTitle}” scores higher than “${patientTitle}”, so “${controlTitle}” is the positive class in Titer.`,
          );
        }
        const confidenceLevel = content.options?.confidenceLevel;
        if (typeof confidenceLevel === "number" && Number.isFinite(confidenceLevel) && confidenceLevel !== 95)
          warn(`the ${confidenceLevel}% confidence level is not transferred — Titer reports 95% confidence intervals.`);
        if (content.options?.confidenceMethod !== undefined && content.options.confidenceMethod !== "WILSON_BROWN")
          warn(`the ${content.options.confidenceMethod} confidence method is not transferred.`);
        warn(
          "Prism's ROC standard error and sensitivity/specificity intervals (Wilson/Brown) are not transferred — Titer reports DeLong's AUC interval, so the interval can differ slightly from Prism's.",
        );
        if (content.options?.reportResultsAs === "FRACTION")
          warn("Prism reported sensitivity/specificity as fractions — Titer's display format applies on open.");
        else if (
          content.options?.reportResultsAs !== undefined &&
          content.options.reportResultsAs !== "PERCENTAGE"
        )
          warn(`reportResultsAs ${content.options.reportResultsAs} is not transferred.`);
        // Re-join: truth/score rows, control scores first. In place
        // only when this ROC is the table's sole analysis and the
        // table holds exactly the two score datasets (the specimen
        // shape) — otherwise a derived table carries the re-join and
        // the source table is untouched.
        const rejoined = {
          columns: ["Title", "Truth", "Score"],
          rows: [
            ...control.values.map((v) => [null, controlTitle, v] as (string | null)[]),
            ...patient.values.map((v) => [null, patientTitle, v] as (string | null)[]),
          ],
        };
        const analysesOnTable = analysisSheets.filter(
          (uid) => analysisByUid.get(uid)?.inputSheets?.[0]?.uid === parentEntry?.sheetUid,
        ).length;
        // Sweep 163: recognize Titer's own written shape — truth/
        // score columns plus the derived Control/Patient split,
        // exactly 4 single-column datasets, this ROC the table's
        // sole analysis, and the truth column partitioning the
        // score column EXACTLY into the control/patient values.
        // Then the truth/score columns are redundant by proof and
        // the re-join replaces the table in place; unrecognized,
        // every import→write→re-import cycle added one orphan
        // table (the re-join needed exactly 2 datasets, the
        // written table has 4).
        const exactWrittenShape = ((): boolean => {
          if (analysesOnTable !== 1 || !parentData || !parentEntry) return false;
          const uids = parentEntry.datasetUids;
          if (uids.length !== 4) return false;
          if (uids.some((uid) => (parentEntry.datasetColumns[uid] ?? []).length !== 1)) return false;
          const others = uids.filter((uid) => uid !== controlUid && uid !== patientUid);
          if (others.length !== 2) return false;
          const colOfUid = (uid: string) => parentEntry.datasetColumnIndexes?.[uid]?.[0];
          const otherCols = others.map(colOfUid);
          if (otherCols.some((c) => c === undefined)) return false;
          // Any excluded cell in the four columns bails to the
          // derived-table path — in-place replacement must not
          // silently discard exclusion flags.
          const allCols = uids.map(colOfUid);
          for (const key of excluded) {
            const c = Number(key.split(",")[1]) - 1;
            if (allCols.includes(c)) return false;
          }
          const cell = (r: number, c: number) => {
            const v = parentData.rows[r]?.[c + 1];
            return v === null || v === undefined || String(v).trim() === "" ? null : String(v).trim();
          };
          // Sweep 167: compare scores as NUMBERS, not strings —
          // the written truth/score table may spell a score "1.0"
          // or "0.50" where the re-joined control/patient values
          // read "1"/"0.5", and the string multiset missed the
          // exact written shape (an orphan table per cycle).
          const sameMultiset = (a: string[], b: string[]) => {
            if (a.length !== b.length) return false;
            const numeric = (xs: string[]) =>
              xs.map((x) => parseCell(x)).sort((p, q) => (p ?? NaN) - (q ?? NaN));
            const na = numeric(a);
            const nb = numeric(b);
            return na.every((x, i) => x !== null && x === nb[i]);
          };
          // Either order of the two non-ROC columns may be truth.
          return [0, 1].some((flip) => {
            const truthCol = otherCols[flip]!;
            const scoreCol = otherCols[1 - flip]!;
            const byLabel = new Map<string, string[]>();
            for (let r = 0; r < parentData.rows.length; r++) {
              const label = cell(r, truthCol);
              const score = cell(r, scoreCol);
              if (label === null || score === null) {
                if (label !== null || score !== null) return false;
                continue;
              }
              if (parseCell(score) === null) return false;
              // Sweep 167: normalize the truth label the same way —
              // "1.0" and "1" (or padded spellings, already trimmed
              // by cell()) are one class, not two.
              const parsedLabel = parseCell(label);
              const key = parsedLabel === null ? label : String(parsedLabel);
              byLabel.set(key, [...(byLabel.get(key) ?? []), score]);
            }
            if (byLabel.size !== 2) return false;
            const groups = [...byLabel.values()];
            return (
              (sameMultiset(groups[0], control.values) && sameMultiset(groups[1], patient.values)) ||
              (sameMultiset(groups[0], patient.values) && sameMultiset(groups[1], control.values))
            );
          });
        })();
        let rocParentId = parentId;
        if (
          analysesOnTable === 1 &&
          ((parentEntry?.datasetUids.length ?? 0) === 2 || exactWrittenShape) &&
          parentData
        ) {
          nodes[parentId] = { ...nodes[parentId], data: rejoined };
          warn(
            `the “${controlTitle}”/“${patientTitle}” score columns were re-joined into Truth/Score columns (positive: “${positiveTitle}”) — Prism stores ROC as two score columns, Titer as truth/score.`,
          );
        } else {
          const derived: ProjectNode = {
            id: genId("table"),
            type: "table",
            name: `${nodes[parentId]?.name ?? "Data"} (ROC truth/score)`,
            parentId: null,
            tableType: "column",
            data: rejoined,
          };
          nodes[derived.id] = derived;
          rootOrder.push(derived.id);
          childOrder[derived.id] = [];
          rocParentId = derived.id;
          warn(
            `the “${controlTitle}”/“${patientTitle}” score columns were re-joined into a new Truth/Score table “${derived.name}” (positive: “${positiveTitle}”) — the source table also carries other data or analyses, so it was left untouched.`,
          );
        }
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId: rocParentId,
          analysisType: "roc-curve",
          analysisParams: { truth: "Truth", score: "Score", positive: positiveTitle } as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[rocParentId].push(node.id);
        report.analyses.push(name);
        await linkRocResultDatasets(sheet, analysisUid, rocParentId, node.id);
      }
    } else if (
      analysisClass === "BLAND_ALTMAN" ||
      analysisClass === "DEMING_REGRESSION" ||
      analysisClass === "AREA_UNDER_CURVE"
    ) {
      // Seq963d specimens (real Prism 11.2): Bland-Altman A_MINUS_B
      // over two method datasets, Deming EQUAL_SD/DIFFERENT_SD over
      // one Y dataset, AUC baseline/peak-height/calcPositivePeaksOnly
      // over Y datasets. Unobserved variants register named.
      const content = (params?.content ?? {}) as {
        data?: { methodAID?: { col?: { uid?: string } }; methodBID?: { col?: { uid?: string } }; handleReplicatesAs?: string };
        calc?: {
          type?: string;
          baseline?: { useSpecificValue?: boolean; value?: number };
          peak?: {
            height?: { definePeakByAmplitudePercentage?: boolean; minimumAmplitudePercentage?: number };
            width?: { ignoreNarrowPeak?: boolean };
            calcPositivePeaksOnly?: boolean;
          };
        };
        model?: { sdType?: string; xSD?: number; ySD?: number };
      };
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        return cols.length > 1 ? cols[0].replace(/_MEAN$/, "") : cols[0];
      };
      const inputNames = inputs.map((ds) => setNameOf(inputDatasetUid(ds)));
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      const badInputs =
        inputNames.some((n) => n === undefined) || new Set(inputNames).size !== inputNames.length;
      if (analysisClass === "BLAND_ALTMAN") {
        const aUid = content.data?.methodAID?.col?.uid;
        const bUid = content.data?.methodBID?.col?.uid;
        const aName = setNameOf(aUid);
        const bName = setNameOf(bUid);
        if (content.calc?.type !== "A_MINUS_B" || !aName || !bName || aName === bName) {
          report.analysesUnsupported.push(
            `${name} (BLAND_ALTMAN — calc type ${content.calc?.type ?? "unknown"} or method datasets missing/identical; only A_MINUS_B was captured, seq963d)`,
          );
          continue;
        }
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId,
          analysisType: "bland-altman",
          analysisParams: { sets: [aName, bName] } as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(name);
      } else if (analysisClass === "DEMING_REGRESSION") {
        const sdType = content.model?.sdType;
        const xSD = content.model?.xSD;
        const ySD = content.model?.ySD;
        if (
          parentEntry?.format !== "xy" ||
          inputs.length !== 1 ||
          badInputs ||
          (sdType !== "EQUAL_SD" && sdType !== "DIFFERENT_SD") ||
          !(typeof xSD === "number" && xSD > 0) ||
          !(typeof ySD === "number" && ySD > 0)
        ) {
          report.analysesUnsupported.push(
            `${name} (DEMING_REGRESSION — source table ${parentEntry?.format ?? "unknown"}, ${inputs.length} input dataset(s), sdType ${sdType ?? "unknown"}; captured shape is one Y dataset on an XY table with EQUAL_SD/DIFFERENT_SD, seq963d)`,
          );
          continue;
        }
        if (content.data?.handleReplicatesAs !== undefined && content.data.handleReplicatesAs !== "INDIVIDUAL")
          warn(`handleReplicatesAs ${content.data.handleReplicatesAs} is not transferred — Titer treats each replicate as an individual point.`);
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId,
          analysisType: "deming-regression",
          analysisParams: {
            y: inputNames[0],
            lambda: sdType === "EQUAL_SD" ? 1 : (ySD / xSD) ** 2,
          } as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(name);
      } else {
        const baseline = content.calc?.baseline;
        const peak = content.calc?.peak;
        if (
          parentEntry?.format !== "xy" ||
          inputs.length < 1 ||
          badInputs ||
          baseline?.useSpecificValue !== true ||
          typeof baseline?.value !== "number" ||
          !Number.isFinite(baseline.value) ||
          peak?.height?.definePeakByAmplitudePercentage !== true ||
          typeof peak?.height?.minimumAmplitudePercentage !== "number" ||
          peak?.width?.ignoreNarrowPeak === true
        ) {
          report.analysesUnsupported.push(
            `${name} (AREA_UNDER_CURVE — source table ${parentEntry?.format ?? "unknown"} or baseline/peak options outside the captured shape: specific baseline value, peak height as % of Y range, no narrow-peak ignoring, seq963d)`,
          );
          continue;
        }
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId,
          analysisType: "area-under-curve",
          analysisParams: {
            baseline: baseline.value,
            ignorePeaksBelow: peak.height.minimumAmplitudePercentage,
            peaksAboveBaselineOnly: peak.calcPositivePeaksOnly === true,
            sets: inputNames as string[],
          } as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(name);
      }
    } else if (
      analysisClass === "MULTIPLE_TWO_SAMPLE_TESTS" ||
      analysisClass === "CHI2" ||
      analysisClass === "SIMPLE_LOGISTIC_REGRESSION" ||
      analysisClass === "PCA"
    ) {
      // Seq963d specimens (real Prism 11.2, captured Dec 26): grouped
      // multiple unpaired t (equal SD, FDR two-stage BKY Q=1%), parts-
      // of-whole chi-square goodness of fit vs expected counts, XY
      // simple logistic on a single Y, and PCA on standardized MV
      // variables. Only those captured shapes import; anything else
      // is named unsupported, never guessed.
      const content = (params?.content ?? {}) as {
        test?: string;
        multipleComparisons?: {
          type?: string;
          fdr?: { test?: string; options?: { discoveryLevel?: number } };
          statistical?: { test?: string };
        };
        data?: {
          expectedValuesType?: string;
          variables?: { col?: { title?: string } }[];
        };
        calc?: {
          test?: string;
          transform?: string;
          componentCount?: number;
          outcomes?: { rowIdx?: number; expectedCount?: number }[];
        };
        options?: { swapDirection?: boolean; confidenceLevel?: number };
      };
      const parentEntry = prismIndex.tables.find((t) => t.nodeId === parentId);
      const inputs = sheet.inputDataSets ?? [];
      const setNameOf = (uid: string | undefined): string | undefined => {
        if (!uid || !parentEntry) return undefined;
        const cols = parentEntry.datasetColumns[uid];
        if (!cols?.length) return undefined;
        if (parentEntry.format === "grouped") return cols[0].split(":")[0];
        return cols.length > 1 ? cols[0].replace(/_MEAN$/, "") : cols[0];
      };
      const inputNames = inputs.map((ds) => setNameOf(inputDatasetUid(ds)));
      const warn = (message: string) =>
        issues.push({ severity: "warning", message: `Analysis “${name}”: ${message}` });
      // Sweep 180: name-based set selection cannot tell apart another
      // dataset in the table sharing an input's title (the guard the
      // seq963 tranche above applies as setsProblem963).
      const tableSetNames = (parentEntry?.datasetUids ?? [])
        .map((uid) => setNameOf(uid))
        .filter((n): n is string => n !== undefined);
      const badInputs =
        inputNames.some((n) => n === undefined) ||
        new Set(inputNames).size !== inputNames.length ||
        inputNames.some(
          (n) => n !== undefined && tableSetNames.filter((m) => m === n).length > 1,
        );
      const addNode = (analysisType: ProjectNode["analysisType"], analysisParams: Record<string, unknown>) => {
        const node: ProjectNode = {
          id: genId("analysis"),
          type: "analysis",
          name,
          parentId,
          analysisType,
          analysisParams: analysisParams as AnalysisParams,
        };
        nodes[node.id] = node;
        childOrder[parentId].push(node.id);
        report.analyses.push(name);
      };
      if (analysisClass === "MULTIPLE_TWO_SAMPLE_TESTS") {
        const mc = content.multipleComparisons;
        const fdrQ = mc?.fdr?.options?.discoveryLevel;
        if (
          parentEntry?.format !== "grouped" ||
          inputs.length !== 2 ||
          badInputs ||
          content.test !== "MULTIPLE_UNPAIRED_TWO_SAMPLE_EQUAL_SD_TESTS" ||
          mc?.type !== "FDR" ||
          mc?.fdr?.test !== "BENJAMINI_KRIEGER_YEKUTIELI" ||
          typeof fdrQ !== "number" ||
          !(fdrQ >= 0.01 && fdrQ <= 50)
        ) {
          report.analysesUnsupported.push(
            `${name} (MULTIPLE_TWO_SAMPLE_TESTS — test ${content.test ?? "unknown"}, correction ${mc?.type ?? "unknown"}/${mc?.fdr?.test ?? mc?.statistical?.test ?? "unknown"}; captured shape is grouped unpaired equal-SD t tests with two-stage BKY FDR, seq963d)`,
          );
          continue;
        }
        if (content.options?.swapDirection === true)
          warn("the swapped comparison direction is not transferred — Titer reports the first group minus the second.");
        addNode("multiple-t-tests", {
          paired: false,
          gaussian: true,
          pooledSd: true,
          correction: "fdr-bky",
          q: fdrQ,
          sets: inputNames as string[],
        });
      } else if (analysisClass === "CHI2") {
        const rawOutcomes = content.calc?.outcomes ?? [];
        const rowIdxs = rawOutcomes.map((o) => o.rowIdx);
        // Sweep 180: duplicate/gapped/missing rowIdx would silently
        // misalign expected counts with observed rows after sorting.
        const rowIdxOk =
          rowIdxs.every((r) => typeof r === "number" && Number.isInteger(r)) &&
          new Set(rowIdxs).size === rowIdxs.length &&
          rowIdxs.every(
            (r) =>
              (r as number) >= Math.min(...(rowIdxs as number[])) &&
              (r as number) < Math.min(...(rowIdxs as number[])) + rowIdxs.length,
          );
        const outcomes = [...rawOutcomes].sort(
          (a, b) => (a.rowIdx ?? 0) - (b.rowIdx ?? 0),
        );
        const expected = outcomes.map((o) => o.expectedCount);
        if (
          inputs.length < 1 ||
          inputs.length > 2 ||
          !rowIdxOk ||
          badInputs ||
          content.data?.expectedValuesType !== "COUNTS" ||
          content.calc?.test !== "CHI_SQUARE_TEST" ||
          expected.length < 2 ||
          expected.some((v) => typeof v !== "number" || !Number.isFinite(v) || v <= 0)
        ) {
          report.analysesUnsupported.push(
            `${name} (CHI2 — expected type ${content.data?.expectedValuesType ?? "unknown"}, test ${content.calc?.test ?? "unknown"}; captured shape is chi-square goodness of fit vs expected counts, seq963d)`,
          );
          continue;
        }
        addNode("chi-square-gof", {
          expectedMode: "counts",
          expectedValues: expected as number[],
          sets: [inputNames[0] as string],
        });
      } else if (analysisClass === "SIMPLE_LOGISTIC_REGRESSION") {
        if (parentEntry?.format !== "xy" || inputs.length !== 1 || badInputs) {
          report.analysesUnsupported.push(
            `${name} (SIMPLE_LOGISTIC_REGRESSION — source table ${parentEntry?.format ?? "unknown"}, ${inputs.length} input dataset(s); captured shape is one Y dataset on an XY table, seq963d)`,
          );
          continue;
        }
        if (
          typeof content.options?.confidenceLevel === "number" &&
          content.options.confidenceLevel !== 95
        )
          warn(`Prism's ${content.options.confidenceLevel}% confidence level is not transferred — Titer reports 95% intervals.`);
        addNode("simple-logistic-regression", { y: inputNames[0] as string });
      } else {
        const rawVariables = content.data?.variables ?? [];
        const variables = rawVariables
          .map((v) => v.col?.title)
          .filter((v): v is string => typeof v === "string" && v.length > 0);
        // Sweep 180: a variable title that is not an imported column
        // of the parent table (or a dropped empty title) would import
        // a PCA over the wrong variables instead of naming it.
        const importedColumns = new Set(
          Object.values(parentEntry?.datasetColumns ?? {}).flat(),
        );
        if (
          !parentEntry ||
          variables.length !== rawVariables.length ||
          variables.length < 2 ||
          new Set(variables).size !== variables.length ||
          variables.some((v) => !importedColumns.has(v)) ||
          content.calc?.transform !== "STANDARDIZE_DATA"
        ) {
          report.analysesUnsupported.push(
            `${name} (PCA — transform ${content.calc?.transform ?? "unknown"}, ${variables.length} variable(s); captured shape is standardized variables, seq963d)`,
          );
          continue;
        }
        addNode("principal-component-analysis", {
          scale: "correlation",
          ...(typeof content.calc?.componentCount === "number" && Number.isInteger(content.calc.componentCount) && content.calc.componentCount > 0
            ? { components: content.calc.componentCount }
            : {}),
          sets: variables,
        });
      }
    } else {
      report.analysesUnsupported.push(`${name} (${analysisClass || "unknown analysis class"} — Prism import mapping unavailable)`);
    }
  }

  // ── Orphans: sheets and tables document.json doesn't list ──
  const listedSheets = new Set([
    ...dataSheets,
    ...transformViews.keys(),
    ...graphSheets,
    ...layoutSheets,
    ...analysisSheets,
    ...infoSheets,
  ]);
  for (const path of Object.keys(zip.files)) {
    const m = /^data\/sheets\/([^/]+)\/sheet\.json$/i.exec(path);
    if (m && !listedSheets.has(m[1].toUpperCase()) && !listedSheets.has(m[1])) report.orphanSheetsIgnored++;
  }
  // Tables referenced by ANY sheet in the zip (listed or orphan) count as
  // referenced; only tables no sheet points at are unreferenced.
  const referencedTables = new Set<string>();
  for (const path of Object.keys(zip.files)) {
    const m = /^data\/sheets\/([^/]+)\/sheet\.json$/i.exec(path);
    if (!m) continue;
    const sheet = await readJson<PrismDataSheet>(path);
    const uid = (sheet?.table as { uid?: string } | undefined)?.uid;
    if (uid) referencedTables.add(uid.toUpperCase());
  }
  for (const path of Object.keys(zip.files)) {
    const m = /^data\/tables\/([^/]+)\/content\.json$/i.exec(path);
    if (m && !referencedTables.has(m[1].toUpperCase())) report.unreferencedTablesIgnored++;
  }

  // A project with no tables is not a project Titer can open — its own
  // parser rejects it ("no readable data tables"). Refuse cleanly instead
  // of writing a .hlx that Titer itself won't read.
  if (report.tables.length === 0) {
    const dataSheetCount = dataSheets.length;
    throw new Error(
      `“${sourceName}” has no data tables Titer can use — all ${dataSheetCount} data sheet(s) were left out, ` +
        `and graphs/layouts are not transferred. Nothing was written.`,
    );
  }

  prismIndex.multiFitDatasetUids = [...multiFitDatasetUids];
  prismIndex.ambiguousLineDatasetUids = [...ambiguousLineDatasetUids];

  return {
    project: { nodes, rootOrder, childOrder, activeNodeId: rootOrder[0] ?? null },
    report,
    prismIndex,
  };
}

/** The transfer report as plain text, for the terminal and the log. */
export function formatReport(report: ConvertReport): string {
  const lines: string[] = [
    `Converted “${report.source}” (Prism ${report.prismVersion}, format ${report.formatVersion}).`,
    `Tables transferred: ${report.tables.length}${report.tables.length ? " — " + report.tables.join(", ") : ""}`,
    `Analyses transferred: ${report.analyses.length}${report.analyses.length ? " — " + report.analyses.join(", ") : ""}`,
  ];
  if (report.analysesUnsupported.length) {
    lines.push(`Analyses not transferred: ${report.analysesUnsupported.join("; ")}`);
  }
  if (report.graphsNotTransferred) {
    lines.push(
      `Graphs not transferred: ${report.graphsNotTransferred}${report.graphNamesNotTransferred?.length ? ` — ${report.graphNamesNotTransferred.join(", ")}` : ""} — re-create in Titer (graph data is stored in a binary format Prism does not document).` +
        (report.regenerableGraphs
          ? ` Regenerate graphs… can rebuild ${report.regenerableGraphs === 1 ? "the auto-created one" : `the ${report.regenerableGraphs} auto-created ones`}.`
          : ""),
    );
  }
  if (report.layoutsNotTransferred) {
    lines.push(
      `Layouts not transferred: ${report.layoutsNotTransferred}${report.layoutNamesNotTransferred?.length ? ` — ${report.layoutNamesNotTransferred.join(", ")}` : ""} — Regenerate graphs… can rebuild each as a figure when its graphs regenerate.`,
    );
  }
  if (report.infoSheets)
    lines.push(
      `Info sheets transferred: ${report.infoSheets}${report.infoSheetNames.length ? " — " + report.infoSheetNames.join(", ") : ""}.`,
    );
  if (report.orphanSheetsIgnored || report.unreferencedTablesIgnored) {
    lines.push(
      `Ignored: ${report.orphanSheetsIgnored} orphan sheet(s) and ${report.unreferencedTablesIgnored} unreferenced table(s) that document.json doesn't list.`,
    );
  }
  for (const issue of report.issues)
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  return lines.join("\n");
}
