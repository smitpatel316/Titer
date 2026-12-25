// One-click graph regeneration on .prism/.pzfx import (Plane seq 291,
// 1.8.1 fast follow-up; design ~/workspace/.helix-future/regen-design.md).
//
// What the spike proved, and this module never re-derives: Prism's graphs
// live in an undocumented binary blob (`data.bin` / the .pzfx `<Template>`
// blob) with no source-table linkage and no kind code — parsing it is a
// NO-GO. The carve-out is the JSON sidecar: an AUTO-created graph's
// `graphs/<id>/sheet.json` (title, isAutoCreated, inputDataSets) + the
// dataset JSON (`data/sets/<uid>.json`, "format") + the parent table's
// format say exactly which graph to build, on which table, with which
// error bars. Hand-made graphs cannot be reconstructed; axis min/max /
// ticks are defaults, not Prism's. Layouts (seq 962): a layout sheet's
// JSON sidecar names its linked graph sheets in order, so a layout
// whose graphs were regenerated is rebuilt as a figure holding those
// graphs in that order — panel geometry/title/background live only in
// the blob and are Titer defaults, disclosed in the report warning
// when a linked graph was not rebuilt.
//
// This module never reads `data.bin`, never hunts UUIDs, never parses the
// blob in any encoding. It reads JSON sidecar files only, plus the
// converted project `convertPrism` already built.
//
// Two routes in:
//   .prism — `planGraphRegeneration(zip, converted)`: the sidecar mapping
//     (§3 of the design), sharing `convertPrism`'s JSZip instance — the
//     source is never unzipped twice.
//   .pzfx — `planPzfxGraphs(imported)`: no sidecar exists, so one proposal
//     per imported table from the heuristic rules H1–H6 (§4), every row
//     badged "Guessed from the table".
//
// Plans live only while the imported project is open: the registry below
// (`setRegenPlans` / `getRegenPlans`) is the import-time document state
// the UI dialog and the MCP tools both read. It is cleared on any project
// load (`use-project-store`'s `loadProject`) and on window close (the
// module dies with the webview); it is never persisted in `.hlx`.
// Within one webview there is exactly one live project, so the registry
// holds one set of plans; the `projectId` recorded at import time (the
// MCP job's resolved id — the UI path doesn't know its window label, so
// it stores null) guards the MCP reads against a stale id.
import type JSZip from "jszip";
import { GRAPH_OPTIONS_BY_TABLE, newGraphOptions } from "../views/graphs";
import { remapGraphOptions } from "./template";
import { inputDatasetUid, plainTitle, readZipTextCapped, replicateCount, replicateRangeProblems, resolveDataFormat } from "./prism";
import type { ConvertResult, PrismInputDataSet, PrismTableIndexEntry } from "./prism";
import type { PzfxImport } from "./pzfx";
import type { GraphOptions, GraphType, ProjectNode, TableErrorFormat } from "../store/types";

/** The data sets an analysis selected, when it selected a proper subset
 *  of its table's sets (CodeRabbit #560): a correlation over B,C of an
 *  A,B,C table must not regenerate a heatmap including A. Undefined
 *  when the analysis names no sets or every set (whole-table stands). */
function analysisSelectedSets(
  analysis: ProjectNode | undefined,
  table: ProjectNode | undefined,
): string[] | undefined {
  const sets = (analysis?.analysisParams as { sets?: unknown } | undefined)?.sets;
  if (!Array.isArray(sets) || sets.length === 0 || !sets.every((s) => typeof s === "string")) return undefined;
  const all = [...new Set((table?.data?.columns ?? []).slice(1))];
  if (all.length > 0 && all.every((name) => (sets as string[]).includes(name))) return undefined;
  // Drop duplicates and names the table no longer holds (sweep 174):
  // a stale name in options.sets draws an empty/missing series.
  const kept = [...new Set(sets as string[])].filter((name) => all.length === 0 || all.includes(name));
  return kept.length ? kept : undefined;
}

/** A plan's provenance: read from Prism's sidecar, or guessed from the table. */
export type GraphPlanOrigin = "sidecar" | "heuristic";

/** The error bars a proposed graph draws (`GRAPH_CHOICES.error`). */
export type RegenError = "none" | "sd" | "sem" | "ci";

/** One proposed graph, in file order — what the preview dialog shows and
 *  what `titer_list_regenerable_graphs` returns. `graphType` / `error`
 *  are null exactly when `reconstructible` is false: the row is shown
 *  with its reason and can never be confirmed. */
export interface GraphPlan {
  /** Stable id: `prism:<graph uid>` for a sidecar graph, `pzfx:<table node id>` for a heuristic one. */
  proposalId: string;
  /** Prism's graph title (sidecar), or the source table's name (heuristic — the title isn't in a .pzfx file). */
  prismTitle: string;
  /** The converted Titer table node the graph plots (null when the source wasn't imported). */
  sourceTableId: string | null;
  sourceTableName: string | null;
  graphType: GraphType | null;
  error: RegenError | null;
  /** The imported analysis the graph draws on (nonlinear fit on an XY graph), when one was imported. */
  linkedAnalysisId?: string;
  linkedAnalysisName?: string;
  /** Which graph option the linked analysis rides in (Lane A):
   *  regAnalysisId for a fit/ROC curve (the default when absent),
   *  ttestAnalysisId for an estimation plot, mlrAnalysisId for the
   *  multiple-regression result graphs, "none" when the analysis is
   *  provenance only (a correlation XY-data scatter draws the table). */
  linkOption?: "regAnalysisId" | "ttestAnalysisId" | "mlrAnalysisId" | "none";
  /** Extra graph options the plan carries (a correlation heatmap's
   *  heatmapCorrelation + shown values). */
  extraOptions?: Partial<GraphOptions>;
  /** A second fitted curve's analysis (Lane A: Prism plots two
   *  nonlinear fits on one data graph) — rides in regAnalysisId2. */
  secondLinkedAnalysisId?: string;
  secondLinkedAnalysisName?: string;
  origin: GraphPlanOrigin;
  /** Which heuristic rule produced this row (H1–H6, heuristic origin only). */
  heuristicRule?: "H1" | "H2" | "H3" | "H4" | "H5" | "H6";
  reconstructible: boolean;
  /** Why not, when it isn't — shown on the row, never guessed around. */
  reason?: string;
  /** y_cv_n row: the SD is derived (mean × CV% / 100), not read from Prism — disclosed, not invented. */
  derivedError?: string;
  /** y_plus_minus / y_high_low row: Prism's asymmetric errors don't transfer. */
  limitNote?: string;
  /** Types the preview offers as Adjust alternatives (design §3 notes). */
  adjustAlternatives?: GraphType[];
  /** Prism layouts (seq 962) this graph is linked into, from each
   *  layout sheet's `linkedGraphSheets` — proposal ids in layout
   *  order. A confirmed graph in a layout rebuilds that layout as a
   *  figure (see applyRegenDecisions). */
  layouts?: {
    layoutUid: string;
    title: string;
    graphProposalIds: string[];
    /** Linked graph titles from document.json's sheetAttributesMap,
     *  by proposal id — naming a linked graph that has no plan
     *  (sweep 170: never the raw prism:<uid>). */
    graphTitles?: Record<string, string>;
  }[];
}

// ── The sidecar mapping table (design §3) ───────────────────────────────

/** What the mapping needs for one graph. `subcolumnCount` is null when
 *  the dataset's replicate ranges are malformed (unknown, never 0). */
export interface SidecarMappingInput {
  /** Prism `table.format` ("column" | "xy" | "grouped" | "survival" | "contingency" | "nested" | …). */
  tableFormat: string;
  /** Prism `table.dataFormat` ("y_sd_n", "y_replicates", …). */
  tableDataFormat: string;
  /** The input dataset's own `format` (from `data/sets/<uid>.json`). */
  datasetFormat: string;
  subcolumnCount: number | null;
  isAutoCreated: boolean;
  hasInputDatasets: boolean;
  sourceResolvable: boolean;
  /** The imported nonlinear-regression analysis for this dataset, if any (XY graphs only). */
  linkedAnalysisId?: string;
  /** Whether that analysis is a sigmoidal (4PL) fit — the preview then offers logistic-curve as an Adjust alternative. */
  linkedAnalysisIsSigmoidal?: boolean;
  /** The converted table records SD as its error format (else SEM, the default). */
  tableErrorIsSd?: boolean;
}

export type SidecarMapping =
  | {
      reconstructible: true;
      graphType: GraphType;
      error: RegenError;
      /** The imported nonlinear-regression analysis for this dataset (XY graphs only). */
      linkedAnalysisId?: string;
      derivedError?: string;
      limitNote?: string;
      adjustAlternatives?: GraphType[];
    }
  | { reconstructible: false; reason: string };

const notReconstructible = (reason: string): SidecarMapping => ({ reconstructible: false, reason });

/**
 * The mapping table, as a pure function (pinned by tests/prism-regen.ts).
 * Type is derived from (table.format, dataset format) — NEVER from the
 * graph title: titles describe the source table, not the graph type.
 * Error-stat precedence follows BUG-9 (`resolveDataFormat`): the table's
 * dataFormat wins when it fits the subcolumn count, else the dataset's
 * own format. Unknown format / non-auto / missing source → NO proposal,
 * listed with its reason, never guessed.
 *
 * Y CV (design §3): the y_cv_n row draws SD bars derived as mean ×
 * CV% / 100 — CONFIRMED against real Prism 11 (Nov 21, 2026:
 * cv-test.prism, Group A SD=10 = 100x10/100, Group B SD=10 =
 * 200x5/100; SEM would have been 5 / 3.33). The derivation is
 * disclosed on the row (`derivedError`).
 */
export function mapSidecarGraph(input: SidecarMappingInput): SidecarMapping {
  if (!input.isAutoCreated) {
    return notReconstructible("Custom graph — it was made by hand in Prism, so it can't be reconstructed from the file.");
  }
  if (!input.hasInputDatasets) {
    return notReconstructible("No source table recorded — the graph doesn't say which table it plots.");
  }
  if (!input.sourceResolvable) {
    return notReconstructible("Source table not imported — the graph's table didn't come across.");
  }
  const resolved =
    input.subcolumnCount === null
      ? input.tableDataFormat
      : resolveDataFormat(input.tableDataFormat, input.datasetFormat, input.subcolumnCount);
  // The table default error: SEM, unless the table records SD.
  const tableDefault: RegenError = input.tableErrorIsSd ? "sd" : "sem";
  const derivedSd = "SD derived as mean × CV% / 100 from the imported MEAN/CV/N columns.";
  const asymmetricLimit =
    "Prism's asymmetric +/− errors don't transfer — Titer error bars are symmetric. The values stay in the table.";
  const link = input.linkedAnalysisId ? { linkedAnalysisId: input.linkedAnalysisId } : {};
  const sigmoidalAlt = input.linkedAnalysisIsSigmoidal ? { adjustAlternatives: ["logistic-curve" as GraphType] } : {};

  const errorFor = (
    format: string,
  ): { error: RegenError; derivedError?: string; limitNote?: string } | null => {
    switch (format) {
      case "y_replicates":
        return { error: tableDefault };
      case "y_sd":
      case "y_sd_n":
        return { error: "sd" };
      case "y_se":
      case "y_se_n":
        return { error: "sem" };
      case "y_cv":
      case "y_cv_n":
        return { error: "sd", derivedError: derivedSd };
      case "y_single":
        return { error: "none" };
      case "y_plus_minus":
      case "y_high_low":
        return { error: "none", limitNote: asymmetricLimit };
      default:
        return null;
    }
  };

  switch (input.tableFormat) {
    case "column":
    case "nested": {
      // A Prism nested table imports as Column (the existing import rule).
      const e = errorFor(resolved);
      if (!e) {
        return notReconstructible(
          `No confident mapping — the dataset format “${resolved}” isn't one Titer maps to a graph.`,
        );
      }
      return {
        reconstructible: true,
        graphType: "mean-error",
        ...e,
        ...(resolved === "y_replicates" ? { adjustAlternatives: ["individual", "box-violin"] as GraphType[] } : {}),
      };
    }
    case "xy": {
      const e = errorFor(resolved);
      if (!e) {
        return notReconstructible(
          `No confident mapping — the dataset format “${resolved}” isn't one Titer maps to a graph.`,
        );
      }
      return { reconstructible: true, graphType: "xy-scatter", ...e, ...link, ...sigmoidalAlt };
    }
    case "grouped": {
      // The summary format decides the error bars, exactly as for column
      // and XY tables: y_sd_n draws SD, y_cv_n derived SD, y_single /
      // y_plus_minus none (with the asymmetric note) — the table default
      // ("sem") is only the y_replicates answer.
      const e = errorFor(resolved);
      if (!e) {
        return notReconstructible(
          `No confident mapping — the dataset format “${resolved}” isn't one Titer maps to a graph.`,
        );
      }
      return {
        reconstructible: true,
        graphType: "grouped-bars",
        ...e,
        adjustAlternatives: ["grouped-scatter", "grouped-box", "grouped-lines"],
      };
    }
    case "survival":
      return { reconstructible: true, graphType: "survival", error: "none" };
    case "contingency":
      return { reconstructible: true, graphType: "grouped-bars", error: "none" };
    default:
      return notReconstructible(`Table format “${input.tableFormat}” isn't one Titer maps to a graph.`);
  }
}

// ── The .prism sidecar planner ───────────────────────────────────────────

interface PrismGraphSheet {
  title?: string | { string?: string };
  isAutoCreated?: boolean;
  /** Real Prism 11 writes these as BARE UID STRINGS (seq 313); the
   *  {uid} object form is accepted too (older/synthetic fixtures). */
  inputDataSets?: PrismInputDataSet[];
}

interface PrismDataSetJson {
  format?: string;
  title?: string | { string?: string };
  /** Prism's dataset attributes — a fitted-line dataset carries DS_ATTR_LINE. */
  attributes?: string[];
  replicates?: { cellAttributes?: { rows?: string; attributes?: string[] }[] }[];
  "replicate ranges"?: { range?: string; replicate?: { cellAttributes?: { rows?: string; attributes?: string[] }[] } }[];
}

/** A fitted-line dataset: Prism marks the derived regression-line dataset
 *  with DS_ATTR_LINE (alongside DS_ATTR_Y). It lives in the analysis's
 *  own "Line" result table, not in a data table — there is no source
 *  table to resolve it to. It resolves to the imported analysis instead:
 *  Titer draws the fit from the linked analysis (regAnalysisId), never
 *  from Prism's derived values. */
const isFittedLineDataset = (
  set: PrismDataSetJson,
  corroboratedOwner: boolean,
): boolean =>
  (set.attributes ?? []).includes("DS_ATTR_LINE") ||
  // Lane A: a nonlinear fit's "Curve" result datasets (the fitted
  // curve and its band, plotted on the data graph) carry
  // DS_ATTR_NO_SYM without DS_ATTR_LINE in the profile specimens —
  // derived curve values with no source table, resolving to the
  // owning fit exactly like a fitted line.
  // Sweep 173: DS_ATTR_NO_SYM alone is not evidence of a fitted
  // curve — a raw line-only series (symbols hidden) carries it too,
  // and treating it as a fitted line silently dropped that series.
  // Require corroboration: the importer proved an owning analysis
  // for this dataset (or recorded it ambiguous between analyses).
  (corroboratedOwner && (set.attributes ?? []).includes("DS_ATTR_NO_SYM"));

/** Read one JSON file from the ZIP, or null when it is missing or isn't valid JSON.
 *  Sweep 105: the cap refusal is NOT swallowed here — readZipTextCapped
 *  throws past the cap, and that must propagate like convertPrism's
 *  readJson lets it, not report the file as missing JSON. Only a JSON
 *  parse failure returns null. */
async function readZipJson<T>(zip: JSZip, path: string): Promise<T | null> {
  const text = await readZipTextCapped(zip, path);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

/**
 * Plan the graphs of a `.prism` file from its JSON sidecar, in file
 * order — one plan per graph in `document.json`'s `sheets.graphs`.
 * Shares `convertPrism`'s JSZip instance (pass the same one); never
 * unzips twice, never reads `data.bin`. Without `converted.prismIndex`
 * there is nothing to resolve against, so no plans — never guess from
 * names. A graph whose sheet is missing is still listed (title unknown),
 * with its reason.
 */
export async function planGraphRegeneration(zip: JSZip, converted: ConvertResult): Promise<GraphPlan[]> {
  const plans: GraphPlan[] = [];
  const index = converted.prismIndex;
  if (!index) return plans;
  const datasetToTable = new Map<string, PrismTableIndexEntry>();
  for (const table of index.tables) {
    for (const uid of table.datasetUids) datasetToTable.set(uid, table);
  }
  const doc = await readZipJson<{
    sheets?: { graphs?: string[]; layouts?: string[] };
    sheetAttributesMap?: Record<string, { title?: string | { string?: string } }>;
  }>(zip, "document.json");
  // Sweep 170: document.json is file data — a non-array sheet list
  // or linkedGraphSheets crashed the planner (mirrors convertPrism's
  // sheetUids guard in prism.ts: non-arrays are left out, non-string
  // entries dropped).
  const uidList = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  const graphUids = uidList(doc?.sheets?.graphs);
  // Seq 962: layout sidecars name their linked graph sheets in order.
  // Read them up front so every plan (reconstructible or not) carries
  // its layout membership — apply needs the not-rebuilt members named.
  const layoutRefsByGraphUid = new Map<
    string,
    { layoutUid: string; title: string; graphProposalIds: string[]; graphTitles: Record<string, string> }[]
  >();
  const allLayoutRefs: {
    layoutUid: string;
    title: string;
    graphProposalIds: string[];
    graphTitles: Record<string, string>;
  }[] = [];
  for (const layoutUid of uidList(doc?.sheets?.layouts)) {
    const layoutSheet = await readZipJson<{
      title?: string | { string?: string };
      linkedGraphSheets?: string[];
    }>(zip, `layouts/${layoutUid}/sheet.json`);
    const linked = uidList(layoutSheet?.linkedGraphSheets);
    const ref = {
      layoutUid,
      title: plainTitle(layoutSheet?.title) || plainTitle(doc?.sheetAttributesMap?.[layoutUid]?.title) || "Layout",
      graphProposalIds: linked.map((u) => `prism:${u}`),
      graphTitles: Object.fromEntries(
        linked
          .map((u) => [`prism:${u}`, plainTitle(doc?.sheetAttributesMap?.[u]?.title)] as const)
          .filter(([, t]) => t !== ""),
      ),
    };
    allLayoutRefs.push(ref);
    for (const u of linked) {
      const refs = layoutRefsByGraphUid.get(u) ?? [];
      refs.push(ref);
      layoutRefsByGraphUid.set(u, refs);
    }
  }
  const titles = doc?.sheetAttributesMap ?? {};

  for (const graphUid of graphUids) {
    const proposalId = `prism:${graphUid}`;
    const sheet = await readZipJson<PrismGraphSheet>(zip, `graphs/${graphUid}/sheet.json`);
    const title =
      plainTitle(sheet?.title) || plainTitle(titles[graphUid]?.title) || "Untitled graph";
    if (!sheet) {
      plans.push({
        proposalId,
        prismTitle: title,
        sourceTableId: null,
        sourceTableName: null,
        graphType: null,
        error: null,
        origin: "sidecar",
        reconstructible: false,
        reason: "The graph's description is missing or unreadable in the file.",
      });
      continue;
    }
    // Sweep 171: inputDataSets is file data — a non-array crashed
    // the planner; decline as no source recorded instead.
    const inputs = Array.isArray(sheet.inputDataSets) ? sheet.inputDataSets : [];
    const pushUnreconstructible = (reason: string, sourceTableId: string | null, sourceTableName: string | null) =>
      plans.push({
        proposalId,
        prismTitle: title,
        sourceTableId,
        sourceTableName,
        graphType: null,
        error: null,
        origin: "sidecar",
        reconstructible: false,
        reason,
      });
    // The no-guess rows first: a hand-made graph can't be rebuilt whatever
    // its source is, and a graph that records no source has nothing to
    // resolve — both outrank the source-resolution reasons below.
    if (sheet.isAutoCreated === false) {
      pushUnreconstructible(
        "Custom graph — it was made by hand in Prism, so it can't be reconstructed from the file.",
        null,
        null,
      );
      continue;
    }
    if (inputs.length === 0) {
      pushUnreconstructible("No source table recorded — the graph doesn't say which table it plots.", null, null);
      continue;
    }
    // Resolve every input dataset before mapping anything: a graph that
    // plots a dataset whose table didn't come across is not proposed —
    // except a fitted-line dataset, which has no table: it lives in the
    // analysis's own "Line" result table and resolves to the imported
    // analysis (the fit is drawn from the linked analysis, never from
    // Prism's derived values).
    let unresolvable = false;
    let mixedTables = false;
    const resolved: { uid: string; table: PrismTableIndexEntry; set: PrismDataSetJson }[] = [];
    const lineUids: string[] = [];
    // Lane D: ROC-curve result datasets resolve to the imported ROC
    // analysis + its truth/score table (index.rocGraphByResultDatasetUid).
    const rocRefs: { tableNodeId: string; analysisNodeId: string }[] = [];
    // Lane A: graphed result-view datasets (estimation / MLR /
    // correlation / survival proportions).
    const resultRefs: { tableNodeId: string; analysisNodeId: string; viewName: string }[] = [];
    for (const input of inputs) {
      const uid = inputDatasetUid(input);
      const table = uid ? datasetToTable.get(uid) : undefined;
      const set = uid ? await readZipJson<PrismDataSetJson>(zip, `data/sets/${uid}.json`) : null;
      if (!uid || !set) {
        unresolvable = true;
        break;
      }
      if (table) {
        if (resolved.length > 0 && resolved[0].table.tableUid !== table.tableUid) mixedTables = true;
        resolved.push({ uid, table, set });
      } else if (index.rocGraphByResultDatasetUid?.[uid]) {
        rocRefs.push(index.rocGraphByResultDatasetUid[uid]);
      } else if (index.resultGraphByDatasetUid?.[uid]) {
        resultRefs.push(index.resultGraphByDatasetUid[uid]);
      } else if (
        isFittedLineDataset(
          set,
          index.analysisNodeByLineDatasetUid?.[uid] !== undefined ||
            (index.ambiguousLineDatasetUids?.includes(uid) ?? false),
        )
      ) {
        lineUids.push(uid);
      } else {
        unresolvable = true;
        break;
      }
    }
    const first = resolved[0];
    if (unresolvable || mixedTables) {
      pushUnreconstructible(
        // Sweep 171: a mixed ROC graph's decline names the ROC
        // result, not a generic multi-table / missing-table reason.
        rocRefs.length > 0
          ? "The graph plots an ROC curve result together with other datasets — Titer can't rebuild a mixed ROC graph from a single ROC analysis."
          : resultRefs.length > 0
            ? `The graph plots a “${resultRefs[0].viewName}” result together with other datasets — Titer can't rebuild a mixed result graph from a single analysis.`
            : mixedTables
            ? "Plots datasets from more than one table — no single source table to build from."
            : "Source table not imported — the graph's table didn't come across.",
        first?.table.nodeId ?? null,
        first?.table.name ?? null,
      );
      continue;
    }
    if (resultRefs.length > 0) {
      // Lane A: the graph plots only an analysis's graphed result-view
      // datasets. Rebuild the matching Titer graph on the imported
      // source table, linked to the imported analysis — drawn from the
      // table + recomputed analysis, never Prism's derived values.
      // Mixed with raw/line/ROC datasets, or spanning two analyses or
      // two views, it declines by name.
      const ref = resultRefs[0];
      if (first || lineUids.length > 0 || rocRefs.length > 0) {
        pushUnreconstructible(
          `The graph plots a “${ref.viewName}” result together with other datasets — Titer can't rebuild a mixed result graph from a single analysis.`,
          first?.table.nodeId ?? null,
          first?.table.name ?? null,
        );
        continue;
      }
      if (
        resultRefs.some(
          (r) => r.analysisNodeId !== ref.analysisNodeId || r.viewName !== ref.viewName,
        )
      ) {
        pushUnreconstructible(
          "The graph plots results from more than one analysis or view — Titer can't draw them from a single analysis.",
          null,
          null,
        );
        continue;
      }
      const mapped: Record<
        string,
        {
          graphType: GraphType;
          linkOption: NonNullable<GraphPlan["linkOption"]>;
          extraOptions?: Partial<GraphOptions>;
        }
      > = {
        "Estimation Plot": { graphType: "estimation-plot", linkOption: "ttestAnalysisId" },
        "Actual vs Predicted plot": { graphType: "observed-fitted", linkOption: "mlrAnalysisId" },
        "Residual plot": { graphType: "residuals", linkOption: "mlrAnalysisId" },
        "Parameter covariance": { graphType: "covariance-heatmap", linkOption: "mlrAnalysisId" },
        "Pearson r": {
          graphType: "heatmap",
          linkOption: "none",
          extraOptions: { heatmapCorrelation: "pearson", heatmapShowValues: true },
        },
        "Spearman r": {
          graphType: "heatmap",
          linkOption: "none",
          extraOptions: { heatmapCorrelation: "spearman", heatmapShowValues: true },
        },
        "XY data": { graphType: "xy-scatter", linkOption: "none" },
        "Survival proportions": { graphType: "survival", linkOption: "none" },
      };
      const target = mapped[ref.viewName];
      const sourceTable = converted.project.nodes[ref.tableNodeId];
      const analysis = converted.project.nodes[ref.analysisNodeId];
      if (!target || !sourceTable || !analysis) {
        pushUnreconstructible(
          "Source table not imported — the graph's table didn't come across.",
          null,
          null,
        );
        continue;
      }
      const offered = GRAPH_OPTIONS_BY_TABLE[sourceTable.tableType ?? "column"].map(
        (o) => o.value,
      );
      if (!(offered as readonly string[]).includes(target.graphType)) {
        pushUnreconstructible(
          `The “${ref.viewName}” graph isn't one Titer offers for a ${sourceTable.tableType ?? "column"} table.`,
          ref.tableNodeId,
          sourceTable.name,
        );
        continue;
      }
      plans.push({
        proposalId,
        prismTitle: title,
        sourceTableId: ref.tableNodeId,
        sourceTableName: sourceTable.name,
        graphType: target.graphType,
        error: "none",
        linkedAnalysisId: ref.analysisNodeId,
        linkedAnalysisName: analysis.name,
        linkOption: target.linkOption,
        ...(() => {
          // Preserve the analysis's selected sets on the result views
          // that draw table sets (correlation heatmap, estimation).
          const sets =
            target.graphType === "heatmap" || target.graphType === "estimation-plot"
              ? analysisSelectedSets(analysis, sourceTable)
              : undefined;
          const extra = { ...target.extraOptions, ...(sets ? { sets } : {}) };
          return Object.keys(extra).length ? { extraOptions: extra } : {};
        })(),
        origin: "sidecar",
        reconstructible: true,
      });
      continue;
    }
    if (!first && rocRefs.length > 0 && lineUids.length === 0) {
      // Lane D: the graph plots only an ROC analysis's curve result
      // dataset. Rebuild Titer's roc-curve graph on the imported
      // truth/score table, linked to the imported ROC analysis —
      // drawn from the imported scores, never Prism's derived curve
      // values. Two different ROC analyses in one graph decline.
      const roc = rocRefs[0];
      if (rocRefs.some((r) => r.analysisNodeId !== roc.analysisNodeId)) {
        pushUnreconstructible(
          "The graph plots ROC curves from more than one analysis — Titer can't draw them from a single ROC analysis.",
          null,
          null,
        );
        continue;
      }
      const rocTable = converted.project.nodes[roc.tableNodeId];
      const rocAnalysis = converted.project.nodes[roc.analysisNodeId];
      if (!rocTable || !rocAnalysis) {
        pushUnreconstructible(
          "Source table not imported — the graph's table didn't come across.",
          null,
          null,
        );
        continue;
      }
      plans.push({
        proposalId,
        prismTitle: title,
        sourceTableId: roc.tableNodeId,
        sourceTableName: rocTable.name,
        graphType: "roc-curve",
        error: "none",
        linkedAnalysisId: roc.analysisNodeId,
        linkedAnalysisName: rocAnalysis.name,
        origin: "sidecar",
        reconstructible: true,
      });
      continue;
    }
    if (!first) {
      // The graph plots only fitted lines — no source data behind them
      // (or, sweep 171, an ROC result mixed with fitted lines).
      pushUnreconstructible(
        rocRefs.length > 0
          ? "The graph plots an ROC curve result together with other datasets — Titer can't rebuild a mixed ROC graph from a single ROC analysis."
          : "No source table recorded — the graph plots only a fitted line, with no data behind it.",
        null,
        null,
      );
      continue;
    }
    // Resolve the fitted line(s) to their owning analysis through the
    // result sheet/table metadata (TITER-590 follow-up): each line UID
    // maps to the analysis whose "Line" result sheet holds it. The old
    // code used only the lines' count and linked via the first raw Y
    // dataset — two fits on the same Y overwrote the shared
    // dataset-to-analysis map, so a graph could receive a different fit
    // from the derived line it actually references (e.g. unconstrained
    // vs forced-origin). The line's owner wins over the raw-dataset
    // link whenever it is known.
    let lineOwner: string | undefined;
    let secondLineOwner: string | undefined;
    let multiOwner = false;
    let ambiguousLine = false;
    // A line with no proved owner (TITER-590 round 2): it must not be
    // silently dropped when a sibling line's owner IS proved — the
    // graph would be drawn with only part of its fitted lines.
    let hasUnresolvedLine = false;
    for (const lineUid of lineUids) {
      if (index.ambiguousLineDatasetUids?.includes(lineUid)) {
        ambiguousLine = true;
        break;
      }
      const owner = index.analysisNodeByLineDatasetUid?.[lineUid];
      if (owner) {
        if (lineOwner === undefined) lineOwner = owner;
        else if (lineOwner !== owner && secondLineOwner === undefined) secondLineOwner = owner;
        else if (lineOwner !== owner && secondLineOwner !== owner) {
          multiOwner = true;
          break;
        }
      } else {
        hasUnresolvedLine = true;
      }
    }
    if (ambiguousLine) {
      pushUnreconstructible(
        "The graph's fitted line is linked to more than one analysis — Titer can't tell which fit it belongs to.",
        first.table.nodeId,
        first.table.name,
      );
      continue;
    }
    // Lane A: two proved owners reconstruct when both are nonlinear
    // fits — the second curve rides in regAnalysisId2 (Prism's profile
    // specimens plot both fits on one data graph). Any other pairing
    // (or a third owner) still declines: Titer draws one regression
    // line, not two.
    const secondIsNonlinear =
      secondLineOwner !== undefined &&
      converted.project.nodes[lineOwner!]?.analysisType === "nonlinear-regression" &&
      converted.project.nodes[secondLineOwner]?.analysisType === "nonlinear-regression";
    if (multiOwner || (secondLineOwner !== undefined && !secondIsNonlinear)) {
      pushUnreconstructible(
        "The graph plots fitted lines from more than one analysis — Titer can't draw them from a single fit.",
        first.table.nodeId,
        first.table.name,
      );
      continue;
    }
    // A proved owner plus an unproved line: the unproved line might
    // belong to a different analysis, and drawing only the proved one
    // would silently lose a fitted line. Decline the mixed graph
    // instead. (No proved owner at all keeps the raw-dataset fallback
    // below — a single fit on the dataset is the only candidate.)
    if (lineOwner !== undefined && hasUnresolvedLine) {
      pushUnreconstructible(
        "The graph plots a fitted line from one analysis and another fitted line whose owning analysis can't be proved — Titer can't tell whether they share one fit.",
        first.table.nodeId,
        first.table.name,
      );
      continue;
    }
    // Exactly one owner: the derived line names its fit. No owner: the
    // lines belong to an analysis whose line-to-node order is unverified
    // (several fits from one analysis sheet) — fall back to the
    // raw-dataset link, unless that dataset was fitted more than once,
    // in which case the last writer is not evidence of anything. The
    // fallback is only a guess for a SINGLE line: several unresolved
    // lines could belong to different fits (or to analyses that weren't
    // imported at all), so the single fit on the dataset must not be
    // substituted for all of them (TITER-590 round 3).
    let linkedNodeId: string | undefined;
    if (lineOwner !== undefined) {
      linkedNodeId = lineOwner;
    } else if (lineUids.length > 0) {
      if (lineUids.length > 1) {
        pushUnreconstructible(
          "The graph plots more than one fitted line whose owning analysis can't be proved — Titer can't tell which fit each line belongs to.",
          first.table.nodeId,
          first.table.name,
        );
        continue;
      }
      if (index.multiFitDatasetUids?.includes(first.uid)) {
        pushUnreconstructible(
          "The graph's fitted line comes from a dataset fitted more than once, and the file doesn't say which fit the line belongs to.",
          first.table.nodeId,
          first.table.name,
        );
        continue;
      }
      linkedNodeId = index.analysisNodeByDatasetUid[first.uid];
      if (!linkedNodeId) {
        // The fitted line belongs to an analysis Titer didn't import, so
        // the fit Prism drew can't be drawn — the scatter alone would
        // misrepresent the graph.
        pushUnreconstructible(
          "The graph's fitted line comes from an analysis that wasn't imported — Titer can't draw the fit.",
          first.table.nodeId,
          first.table.name,
        );
        continue;
      }
    } else {
      linkedNodeId = index.analysisNodeByDatasetUid[first.uid];
    }
    if (rocRefs.length > 0) {
      // Sweep 171: ROC-specific reason (was the multi-table one,
      // false when the raw datasets share the ROC table).
      pushUnreconstructible(
        "The graph plots an ROC curve result together with other datasets — Titer can't rebuild a mixed ROC graph from a single ROC analysis.",
        first.table.nodeId,
        first.table.name,
      );
      continue;
    }
    const mapping = mapSidecarGraph({
      tableFormat: first.table.format,
      tableDataFormat: first.table.dataFormat,
      datasetFormat: first.set.format ?? "",
      // The importer's resolved width wins: a dataset whose count was
      // inferred (malformed ranges, or an unusable table replicatesCount)
      // re-derives as 0 / null from the original metadata, which would
      // misplan its error bars (CodeRabbit #359).
      subcolumnCount:
        first.table.datasetSubcolumnCounts?.[first.uid] ??
        (replicateRangeProblems(first.set).length > 0
          ? null
          : replicateCount(first.set, { replicatesCount: first.table.replicatesCount })),
      isAutoCreated: true,
      hasInputDatasets: true,
      sourceResolvable: true,
      linkedAnalysisId: first.table.format === "xy" ? linkedNodeId : undefined,
      linkedAnalysisIsSigmoidal:
        first.table.format === "xy" && linkedNodeId !== undefined
          ? (converted.project.nodes[linkedNodeId]?.analysisParams as { model?: string } | undefined)?.model?.startsWith("sigmoidal") ?? false
          : false,
      tableErrorIsSd: converted.project.nodes[first.table.nodeId]?.data?.errorFormat === "sd",
    });
    if (!mapping.reconstructible) {
      pushUnreconstructible(mapping.reason, first.table.nodeId, first.table.name);
      continue;
    }
    // Sweep 173: a second fitted curve rides only on an xy-scatter;
    // on any other mapped type it was silently dropped from the plan.
    if (secondLineOwner && mapping.graphType !== "xy-scatter") {
      pushUnreconstructible(
        "The graph plots two fitted curves, which Titer can only draw on an XY scatter graph.",
        first.table.nodeId,
        first.table.name,
      );
      continue;
    }
    const linkedId = mapping.linkedAnalysisId;
    const linkedNode = linkedId ? converted.project.nodes[linkedId] : undefined;
    plans.push({
      proposalId,
      prismTitle: title,
      sourceTableId: first!.table.nodeId,
      sourceTableName: first!.table.name,
      graphType: mapping.graphType,
      error: mapping.error,
      ...(linkedId ? { linkedAnalysisId: linkedId, linkedAnalysisName: linkedNode?.name } : {}),
      ...(secondLineOwner && mapping.graphType === "xy-scatter"
        ? {
            secondLinkedAnalysisId: secondLineOwner,
            secondLinkedAnalysisName: converted.project.nodes[secondLineOwner]?.name,
          }
        : {}),
      origin: "sidecar",
      reconstructible: true,
      ...(mapping.derivedError ? { derivedError: mapping.derivedError } : {}),
      ...(mapping.limitNote ? { limitNote: mapping.limitNote } : {}),
      ...(mapping.adjustAlternatives ? { adjustAlternatives: mapping.adjustAlternatives } : {}),
    });
  }
  for (const plan of plans) {
    const refs = layoutRefsByGraphUid.get(plan.proposalId.slice("prism:".length));
    if (refs && refs.length > 0) plan.layouts = refs;
  }
  // Sweep 171: a layout linked only to graphs with no plan (or to
  // none) attached to nothing and vanished silently — carry it as
  // an unreconstructible row naming the layout, so the preview
  // lists it and applyRegenDecisions warns by name.
  const plannedIds = new Set(plans.map((plan) => plan.proposalId));
  for (const ref of allLayoutRefs) {
    if (ref.graphProposalIds.some((id) => plannedIds.has(id))) continue;
    plans.push({
      proposalId: `prism-layout:${ref.layoutUid}`,
      prismTitle: ref.title,
      sourceTableId: null,
      sourceTableName: null,
      graphType: null,
      error: null,
      origin: "sidecar",
      reconstructible: false,
      reason: `Layout “${ref.title}” was not rebuilt as a figure — none of its linked graphs were regenerated.`,
      layouts: [ref],
    });
  }
  return plans;
}

// ── The .pzfx heuristic planner (design §4, rules H1–H6) ────────────────

/** The error a table's column names imply: `_SD` → sd, `_SEM`/`_SE` →
 *  sem, `_CV` → sd derived from mean × CV% / 100, `_PLUSERROR` /
 *  `_MINUSERROR` → none (asymmetric, doesn't transfer). Null when the
 *  names carry no error signal. */
function summaryErrorFromNames(names: string[]): {
  error: RegenError;
  derivedError?: string;
  limitNote?: string;
} | null {
  if (names.some((n) => /_SD$/i.test(n))) return { error: "sd" };
  if (names.some((n) => /_SEM$/i.test(n) || /_SE$/i.test(n))) return { error: "sem" };
  if (names.some((n) => /_CV$/i.test(n))) {
    return { error: "sd", derivedError: "SD derived as mean × CV% / 100 from the imported MEAN/CV/N columns." };
  }
  if (names.some((n) => /_PLUSERROR$/i.test(n) || /_MINUSERROR$/i.test(n))) {
    return {
      error: "none",
      limitNote:
        "Prism's asymmetric +/− errors don't transfer — Titer error bars are symmetric. The values stay in the table.",
    };
  }
  return null;
}

/** Whether the column names are summary subcolumns (MEAN/SD/SEM/CV/N/
 *  +error), rather than raw replicates (`_1`, `_2`, …) or single values. */
const isSummaryNames = (names: string[]): boolean =>
  names.some((n) => /_(MEAN|SD|SEM|SE|CV|N|PLUSERROR|MINUSERROR)$/i.test(n));

/** Whether the values of a column hold at least one finite number. */
function hasNumericValues(node: ProjectNode, columnIndex: number): boolean {
  return (node.data?.rows ?? []).some((row) => {
    const v = row[columnIndex];
    return v !== null && v !== "" && Number.isFinite(Number(v));
  });
}

/**
 * One proposal per imported table, from the heuristic rules H1–H6, in
 * file order. Every row is badged "Guessed from the table" with its rule
 * — Prism's graph type is not in a .pzfx file, so nothing here claims
 * to be what Prism drew. A linked nonlinear fit is never assumed for
 * .pzfx (`parsePzfx` imports no analyses).
 */
export function planPzfxGraphs(imported: PzfxImport): GraphPlan[] {
  const plans: GraphPlan[] = [];
  for (const tableId of imported.project.rootOrder) {
    const node = imported.project.nodes[tableId];
    if (!node || node.type !== "table" || !node.data) continue;
    const proposalId = `pzfx:${tableId}`;
    const tableType = node.tableType ?? "column";
    const tableDefault: RegenError = node.data.errorFormat === "sd" ? "sd" : "sem";
    const base = {
      proposalId,
      prismTitle: node.name,
      sourceTableId: tableId,
      sourceTableName: node.name,
      origin: "heuristic" as GraphPlanOrigin,
      reconstructible: true,
    };
    const guessed = (rule: "H1" | "H2" | "H3" | "H4" | "H5" | "H6") => ({ heuristicRule: rule });
    if (tableType === "survival") {
      plans.push({ ...base, graphType: "survival", error: "none", ...guessed("H1") });
    } else if (tableType === "grouped") {
      plans.push({
        ...base,
        graphType: "grouped-bars",
        error: tableDefault,
        adjustAlternatives: ["grouped-scatter", "grouped-box", "grouped-lines"],
        ...guessed("H2"),
      });
    } else if (tableType === "xy") {
      if (!hasNumericValues(node, 1)) {
        plans.push({
          ...base,
          graphType: null,
          error: null,
          reconstructible: false,
          reason: "The X column isn't numeric, so no XY graph can be drawn from it.",
        });
        continue;
      }
      // Y columns follow X (and its error column, when Prism wrote one).
      let yNames = node.data.columns.slice(2);
      if (yNames[0] === `${node.data.columns[1]} error`) yNames = yNames.slice(1);
      const summary = summaryErrorFromNames(yNames);
      const replicates = yNames.some((n) => /_\d+$/.test(n));
      const error = summary?.error ?? (replicates ? tableDefault : "none");
      plans.push({
        ...base,
        graphType: "xy-scatter",
        error,
        ...(summary?.derivedError ? { derivedError: summary.derivedError } : {}),
        ...(summary?.limitNote ? { limitNote: summary.limitNote } : {}),
        ...guessed("H3"),
      });
    } else if (tableType === "column") {
      const names = node.data.columns.slice(1);
      if (isSummaryNames(names)) {
        const summary = summaryErrorFromNames(names);
        plans.push({
          ...base,
          graphType: "mean-error",
          error: summary?.error ?? "none",
          ...(summary?.derivedError ? { derivedError: summary.derivedError } : {}),
          ...(summary?.limitNote ? { limitNote: summary.limitNote } : {}),
          ...guessed("H5"),
        });
      } else {
        plans.push({
          ...base,
          graphType: "mean-error",
          error: tableDefault,
          adjustAlternatives: ["individual", "box-violin"],
          ...guessed("H4"),
        });
      }
    } else if (tableType === "contingency") {
      plans.push({ ...base, graphType: "grouped-bars", error: "none", ...guessed("H6") });
    } else {
      plans.push({
        ...base,
        graphType: null,
        error: null,
        reconstructible: false,
        reason: `No heuristic rule covers a ${tableType} table.`,
      });
    }
  }
  return plans;
}

/** How many of the plans can be built, for `titer_import_prism`'s counts. */
export function regenPlanCounts(plans: GraphPlan[]): { regenerable: number; notRegenerable: number } {
  return {
    regenerable: plans.filter((p) => p.reconstructible).length,
    notRegenerable: plans.filter((p) => !p.reconstructible).length,
  };
}

// ── The import-time plan registry ────────────────────────────────────────

/**
 * The current window's import-time plans (see the module docs). One set
 * per webview — one live project at a time. The UI import paths store
 * `null` as the project id (the frontend doesn't know its window label);
 * the MCP import job stores the resolved id, so its reads can check it.
 */
let storedPlans: { projectId: string | null; plans: GraphPlan[] } | null = null;

export function setRegenPlans(projectId: string | null, plans: GraphPlan[]): void {
  storedPlans = { projectId, plans };
}

export function getRegenPlans(projectId?: string | null): GraphPlan[] | null {
  if (!storedPlans) return null;
  if (projectId != null && storedPlans.projectId != null && storedPlans.projectId !== projectId) return null;
  return storedPlans.plans;
}

export function clearRegenPlans(): void {
  storedPlans = null;
}

// ── Applying decisions (the UI dialog and the MCP tool share this) ───────

export interface RegenDecision {
  proposalId: string;
  action: "confirm" | "skip";
  overrides?: {
    graphType?: string;
    error?: string;
    name?: string;
    /** null clears the proposed link. */
    linkedAnalysisId?: string | null;
    /** The second fitted curve's analysis; null clears it (sweep 173
     *  C11 — it used to be invisible and uneditable in the dialog). */
    secondLinkedAnalysisId?: string | null;
  };
}

export interface RegenDeps {
  getState: () => { nodes: Record<string, ProjectNode> };
  createGraph: (parentId: string, graphType: GraphType, graphOptions?: GraphOptions) => string;
  renameNode: (id: string, name: string) => void;
  /** Seq 962: build a figure from graph ids (layout reconstruction).
   *  Optional so a harness without figures still regenerates graphs —
   *  the layout is then named in a warning, never silently dropped. */
  createFigure?: (graphIds: string[]) => string;
}

export interface RegenReport {
  created: { graphId: string; graphType: GraphType; name: string; origin: GraphPlanOrigin }[];
  /** Layouts rebuilt as figures (seq 962), panels in layout order. */
  figures: { figureId: string; name: string; graphIds: string[] }[];
  skipped: { proposalId: string; prismTitle: string }[];
  notReconstructible: { proposalId: string; prismTitle: string; reason: string }[];
  warnings: string[];
}

const ERROR_CHOICES: readonly string[] = ["none", "sd", "sem", "ci"];

/**
 * Create the confirmed graphs, exactly as the preview / MCP decisions
 * say. One decision per proposal is REQUIRED — no "create all", no
 * undecided proposal, unknown ids rejected. A confirmed row is validated
 * like `titer_build_graph`: the type must be offered for the table
 * (`GRAPH_OPTIONS_BY_TABLE`), the error must be a choice, the name
 * non-empty, a linked analysis must exist and belong to the same table.
 * Creation reuses the one graph path (`createGraph` +
 * `newGraphOptions`); the link goes through `remapGraphOptions` with an
 * identity map, so a link whose analysis is gone is dropped with a
 * warning instead of pointing at nothing. Throws on the first invalid
 * decision — nothing is created when the decisions don't validate: the
 * run is two passes, a validate pass over every decision first and a
 * create pass second, so a bad decision at index N never leaves index
 * 0..N-1's graphs behind for a retry to duplicate.
 * (The caller clears the plans once the run is done: the offer is
 * import-time, and a second run would rebuild the same graphs.)
 */
export function applyRegenDecisions(plans: GraphPlan[], decisions: RegenDecision[], deps: RegenDeps): RegenReport {
  if (plans.length === 0) {
    throw new Error(
      "This project has no import-time graph plans — import a .prism or .pzfx file first, then regenerate its graphs.",
    );
  }
  const byId = new Map(plans.map((p) => [p.proposalId, p]));
  const seen = new Set<string>();
  for (const d of decisions) {
    if (seen.has(d.proposalId)) throw new Error(`Two decisions for “${d.proposalId}” — one decision per proposed graph.`);
    seen.add(d.proposalId);
    if (!byId.has(d.proposalId)) throw new Error(`Unknown proposal “${d.proposalId}” — list the regenerable graphs first.`);
    if (d.action !== "confirm" && d.action !== "skip") {
      throw new Error(`Decision for “${d.proposalId}” must be "confirm" or "skip", not “${String(d.action)}”.`);
    }
  }
  const missing = plans.filter((p) => !seen.has(p.proposalId));
  if (missing.length > 0) {
    throw new Error(
      `One decision per proposed graph is required — no decision for: ${missing.map((p) => `“${p.prismTitle}”`).join(", ")}.`,
    );
  }
  const state = deps.getState();
  const report: RegenReport = { created: [], figures: [], skipped: [], notReconstructible: [], warnings: [] };
  // Pass 1 — validate EVERY decision's content before creating anything.
  // A bad decision at index N must not leave index 0..N-1's graphs
  // behind: the caller clears the plans after the run, so a retry would
  // rebuild them and duplicate the graphs. This pass only reads state
  // and fills the report's skip rows; the remap runs here too because it
  // is pure, and a dropped link is a warning, not a mutation.
  const resolvedById = new Map<
    string,
    { plan: GraphPlan; graphType: GraphType; options: GraphOptions; name: string }
  >();
  for (let i = 0; i < plans.length; i++) {
    const plan = plans[i];
    const decision = decisions.find((d) => d.proposalId === plan.proposalId)!;
    if (!plan.reconstructible) {
      if (decision.action === "confirm") {
        throw new Error(`“${plan.prismTitle}” can't be rebuilt (${plan.reason ?? "no confident mapping"}) — skip it instead.`);
      }
      report.notReconstructible.push({ proposalId: plan.proposalId, prismTitle: plan.prismTitle, reason: plan.reason ?? "" });
      continue;
    }
    if (decision.action === "skip") {
      report.skipped.push({ proposalId: plan.proposalId, prismTitle: plan.prismTitle });
      continue;
    }
    const tableId = plan.sourceTableId!;
    const table = state.nodes[tableId];
    if (!table || table.type !== "table") {
      throw new Error(`The source table for “${plan.prismTitle}” is gone — the project changed since the import.`);
    }
    const tableType = table.tableType ?? "column";
    const graphType = (decision.overrides?.graphType ?? plan.graphType) as GraphType;
    const offered = GRAPH_OPTIONS_BY_TABLE[tableType].map((o) => o.value);
    if (!(offered as readonly string[]).includes(graphType)) {
      throw new Error(
        `Graph type “${graphType}” is not offered for a ${tableType} table — the types for this table are: ${offered.join(", ")}.`,
      );
    }
    const error = (decision.overrides?.error ?? plan.error ?? "none") as RegenError;
    if (!ERROR_CHOICES.includes(error)) {
      throw new Error(`Error bars for “${plan.prismTitle}” must be one of: ${ERROR_CHOICES.join(", ")}.`);
    }
    const name = decision.overrides?.name !== undefined ? decision.overrides.name : plan.prismTitle;
    if (typeof name !== "string" || name.trim() === "") {
      throw new Error(`The graph name for “${plan.prismTitle}” must not be empty.`);
    }
    // The linked analysis: the proposal's, unless the decision clears or
    // replaces it. It must exist and belong to this table, and it rides
    // in the option the plan names (Lane A: regAnalysisId for a fit/ROC
    // curve, ttestAnalysisId for an estimation plot, mlrAnalysisId for
    // the multiple-regression result graphs; "none" is provenance only
    // — the graph draws the table, so no link option is set).
    const linkedId =
      decision.overrides && "linkedAnalysisId" in decision.overrides
        ? decision.overrides.linkedAnalysisId
        : plan.linkedAnalysisId;
    const linkOption = plan.linkOption ?? "regAnalysisId";
    const linkGraphTypes: Record<string, GraphType[]> = {
      regAnalysisId: ["xy-scatter", "logistic-curve", "roc-curve"],
      ttestAnalysisId: ["estimation-plot"],
      mlrAnalysisId: ["observed-fitted", "residuals", "covariance-heatmap"],
    };
    let linkId: string | undefined;
    if (linkedId !== undefined && linkedId !== null && linkOption !== "none") {
      if (!linkGraphTypes[linkOption]?.includes(graphType)) {
        throw new Error(
          `A linked analysis (${linkOption}) does not apply to a “${graphType}” graph — it applies to: ${(linkGraphTypes[linkOption] ?? []).join(", ")}.`,
        );
      }
      const analysis = state.nodes[linkedId];
      if (!analysis || analysis.type !== "analysis") {
        throw new Error(`No analysis with id “${linkedId}” — list the project's analyses first.`);
      }
      if (analysis.parentId !== tableId) {
        throw new Error(`Analysis “${analysis.name}” belongs to another table, not “${table.name}”.`);
      }
      // Kind compatibility (CodeRabbit #560): an ROC analysis on an
      // xy-scatter was drawn as OLS; enforce the dialog's picker rules
      // at confirmation too (MCP decisions bypass the picker).
      const kindOk: Record<string, string[]> = {
        "xy-scatter": ["nonlinear-regression", "linear-regression", "simple-logistic-regression"],
        "logistic-curve": ["simple-logistic-regression"],
        "roc-curve": ["roc-curve"],
        "estimation-plot": ["compare-two-groups"],
        "observed-fitted": ["multiple-regression"],
        residuals: ["multiple-regression"],
        "covariance-heatmap": ["multiple-regression"],
      };
      const allowedKinds = kindOk[graphType];
      if (allowedKinds && !allowedKinds.includes(analysis.analysisType ?? "")) {
        throw new Error(
          `Analysis “${analysis.name}” (${analysis.analysisType ?? "unknown"}) cannot be linked to a “${graphType}” graph — it needs: ${allowedKinds.join(", ")}.`,
        );
      }
      linkId = linkedId;
    }
    let secondLinkId: string | undefined;
    const secondLinkedId =
      decision.overrides && "secondLinkedAnalysisId" in decision.overrides
        ? decision.overrides.secondLinkedAnalysisId
        : plan.secondLinkedAnalysisId;
    if (secondLinkedId) {
      // Sweep 173: a graph-type override silently dropped the second
      // fitted curve; refuse like the first linked analysis instead.
      if (graphType !== plan.graphType || graphType !== "xy-scatter") {
        throw new Error(
          `A second fitted curve only applies to the planned XY scatter graph — not to \u201c${graphType}\u201d. Skip the graph or keep its planned type so the second curve is not lost.`,
        );
      }
      const second = state.nodes[secondLinkedId];
      if (!second || second.type !== "analysis" || second.parentId !== tableId) {
        throw new Error(`The second fitted curve's analysis for “${plan.prismTitle}” is gone or belongs to another table.`);
      }
      // Duplicate owner guard (CodeRabbit #560): if Adjust picked the
      // second fit as the primary too, drawing it twice (solid +
      // dashed) is never intended — drop the second.
      secondLinkId = secondLinkedId === linkId ? undefined : secondLinkedId;
    }
    const tableError: TableErrorFormat | undefined = error === "sd" || error === "sem" ? error : undefined;
    const setsAnalysisId = linkId ?? (linkOption === "none" ? (linkedId ?? undefined) : undefined);
    const selectedSets =
      graphType === plan.graphType && (graphType === "heatmap" || graphType === "estimation-plot")
        ? analysisSelectedSets(setsAnalysisId ? state.nodes[setsAnalysisId] : undefined, table)
        : undefined;
    // Sweep 174: when Adjust replaced the linked analysis with one
    // that selected no subset, the plan's extraOptions.sets (derived
    // from the ORIGINAL analysis) must not survive onto the new link.
    const planExtra =
      graphType === plan.graphType && plan.extraOptions
        ? { ...plan.extraOptions }
        : undefined;
    if (planExtra && setsAnalysisId && !selectedSets) delete planExtra.sets;
    const options: GraphOptions = {
      ...newGraphOptions(graphType, tableError),
      // The plan's extra options (a correlation heatmap's mode) stand
      // only for the graph type they were planned for.
      ...(planExtra ?? {}),
      ...(selectedSets ? { sets: selectedSets } : {}),
      error,
      title: name,
      ...(linkId && linkOption !== "none" ? { [linkOption]: linkId } : {}),
      ...(secondLinkId ? { regAnalysisId2: secondLinkId } : {}),
    };
    // The link rides the same remap the method-file apply path uses: an
    // identity map, so a link whose analysis vanished since the import is
    // dropped (and warned about) instead of pointing at nothing.
    const idMap: Record<string, string> = {
      ...(linkId ? { [linkId]: linkId } : {}),
      ...(secondLinkId ? { [secondLinkId]: secondLinkId } : {}),
    };
    const { options: remapped, dropped } = remapGraphOptions(options, idMap);
    if (linkOption !== "none" && dropped.includes(linkOption)) {
      report.warnings.push(`“${name}”: the linked analysis is gone, so the graph was built without it.`);
    }
    if (secondLinkId && dropped.includes("regAnalysisId2")) {
      report.warnings.push(`“${name}”: the second fitted curve's analysis is gone, so the graph was built without it.`);
    }
    resolvedById.set(plan.proposalId, { plan, graphType, options: remapped ?? options, name });
  }
  // Pass 2 — create exactly what pass 1 validated, in plan order. By
  // here nothing can throw for a bad decision, so a run either creates
  // every confirmed graph or none at all.
  const createdByProposal = new Map<string, string>();
  for (const plan of plans) {
    const item = resolvedById.get(plan.proposalId);
    if (!item) continue;
    const graphId = deps.createGraph(plan.sourceTableId!, item.graphType, item.options);
    deps.renameNode(graphId, item.name);
    createdByProposal.set(plan.proposalId, graphId);
    report.created.push({ graphId, graphType: item.graphType, name: item.name, origin: plan.origin });
  }
  // Seq 962: rebuild each Prism layout as a figure over the graphs
  // that were actually created, in the layout's linked order. A
  // layout with no created graph is not built (nothing to hold); a
  // partially rebuilt layout names every linked graph left out, and
  // panel geometry is Titer's default grid — Prism's lives only in
  // the layout blob, which is never read.
  const seenLayouts = new Set<string>();
  for (const plan of plans) {
    for (const layout of plan.layouts ?? []) {
      if (seenLayouts.has(layout.layoutUid)) continue;
      seenLayouts.add(layout.layoutUid);
      const graphIds = layout.graphProposalIds
        .map((id) => createdByProposal.get(id))
        .filter((id): id is string => id !== undefined);
      if (graphIds.length === 0) {
        // Sweep 170: a layout whose graphs none regenerated vanished
        // unnamed — warn, naming it and its linked graphs (title
        // from the plan, else sheetAttributesMap via graphTitles,
        // never the raw prism:<uid>).
        const titles = layout.graphProposalIds.map(
          (id) => plans.find((p) => p.proposalId === id)?.prismTitle ?? layout.graphTitles?.[id] ?? "Untitled graph",
        );
        report.warnings.push(
          `Layout “${layout.title}” was not rebuilt as a figure — none of its graphs were regenerated (${titles.map((t) => `“${t}”`).join(", ")}).`,
        );
        continue;
      }
      if (!deps.createFigure) {
        report.warnings.push(
          `Layout “${layout.title}” was not rebuilt as a figure — this surface can't create figures. Its graphs were built; assemble the figure with the figure builder.`,
        );
        continue;
      }
      const figureId = deps.createFigure(graphIds);
      deps.renameNode(figureId, layout.title);
      report.figures.push({ figureId, name: layout.title, graphIds });
      const missing = layout.graphProposalIds.filter((id) => !createdByProposal.has(id));
      if (missing.length > 0) {
        const titles = missing.map(
          (id) =>
            plans.find((p) => p.proposalId === id)?.prismTitle ?? layout.graphTitles?.[id] ?? "Untitled graph",
        );
        report.warnings.push(
          `Layout “${layout.title}” was rebuilt as a figure without ${titles.map((t) => `“${t}”`).join(", ")} — that graph was not regenerated. Panel arrangement is Titer's default grid.`,
        );
      }
    }
  }
  return report;
}
