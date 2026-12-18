// Anonymous feature-usage telemetry (Plane 10, Lane B): the opt-in
// `usage` category of the shared v1 daily payload.
//
// PRIVACY CONTRACT (non-negotiable, see the Plane 10 brief): counts and
// coarse buckets only. No persistent user/device/install ID, no account,
// no IP storage, no fingerprinting. Every field is enumerated in this
// module's allowlists; anything outside them is dropped, never passed
// through — an unknown analysis/graph type, provider, format, or tool
// name can never reach a payload. No free text, file names/paths,
// project/table/column names, data values, AI prompts/responses, model
// names, or keys are ever stored here: file names are reduced to a
// format enum in memory at the seam and discarded, MCP tool names live
// only in a session-memory Set (for distinct counting) and are never
// persisted or sent, and AI providers are reduced to a coarse class.
//
// Consent: `telemetryUsage` (preferences.ts) defaults OFF. Every record
// entry point checks consent at increment time; `buildUsageRollup`
// checks again at build time and returns null (discarding the queued
// counters) when consent is off. Turning consent off via
// `setUsageTelemetryConsent(false)` discards the accumulator at once.
//
// Fail-silent: every public function swallows its own errors. Telemetry
// must never throw into product code, crash, or block the app — a
// throwing storage backend makes recording a silent no-op while the
// product action succeeds (pinned in tests/plane10/telemetry-usage.ts).
//
// Lane composition: Lane A owns the canonical schema module
// (`src/lib/telemetry-schema.ts`: `buildTelemetryPayload`,
// `assertAllowlisted`, the queue helpers) and the send path (Lane E).
// Lane B deliberately does NOT duplicate that module. This file exports
// the `UsageRollup` shape exactly as spec'd in the shared v1 schema so
// Lane A's builder can consume it directly; when Lane A's branch lands,
// the one-line swap is to import/re-export the rollup type from
// `./telemetry-schema` instead of the local copy below. Until then this
// module is self-contained and its pins drive it directly. No endpoint
// is named here — sending is Lane D/E's seam (`buildUsageRollup` +
// `resetUsageAfterSuccessfulSend` are the hand-off).

import { AI_CHAT_PROVIDERS, type AiProviderId } from "./ai-providers";
import { loadTelemetryUsage, saveTelemetryUsage } from "./preferences";

// ── Schema v1 rollup shape (shared contract; Lane A canonical) ─────────

/** Import/export format buckets. `.pzt` (a Titer template) reads as
 *  `hlx` — it is the native project format under another extension. */
export type TelemetryFileFormat = "csv" | "xlsx" | "pzfx" | "prism" | "hlx" | "pzf" | "other";

export const TELEMETRY_FILE_FORMATS: readonly TelemetryFileFormat[] = [
  "csv",
  "xlsx",
  "pzfx",
  "prism",
  "hlx",
  "pzf",
  "other",
];

/** Table-size buckets by stored row count. */
export type TableSizeBucket = "lt100" | "b100_1k" | "b1k_10k" | "b10k_100k" | "b100k_500k" | "gt500k";

export const TABLE_SIZE_BUCKETS: readonly TableSizeBucket[] = [
  "lt100",
  "b100_1k",
  "b1k_10k",
  "b10k_100k",
  "b100k_500k",
  "gt500k",
];

/** Coarse AI provider classes. Model names are never recorded. */
export type AiProviderClass = "anthropic" | "openai" | "google" | "ollama" | "other";

export const AI_PROVIDER_CLASSES: readonly AiProviderClass[] = ["anthropic", "openai", "google", "ollama", "other"];

/** Distinct MCP tools used in the window, bucketed. */
export type McpDistinctToolsBucket = "0" | "1-5" | "6-20" | "21+";

/** Enabled plugins at rollup time, bucketed. */
export type PluginsEnabledBucket = "0" | "1" | "2-5" | "6+";

/** The daily `usage` rollup (shared schema v1). Counts accumulate
 *  on-device since the last successful send; a daily payload built
 *  after an offline stretch therefore covers the whole stretch.
 *  `aiChatDaysByProviderClass` / `flowJoUsedDays` count distinct days
 *  in that window. `pluginsEnabledBucket` is present only when a count
 *  could be read at build time. Maps are sparse (zero entries omitted);
 *  the fixed-key objects always carry every key. */
export interface UsageRollup {
  analysesRunByType: Record<string, number>;
  graphsCreatedByType: Record<string, number>;
  importsByFormat: Record<TelemetryFileFormat, number>;
  exportsByFormat: Record<TelemetryFileFormat, number>;
  tableSizeBuckets: Record<TableSizeBucket, number>;
  aiChatDaysByProviderClass: Record<AiProviderClass, number>;
  mcpDistinctToolsBucket: McpDistinctToolsBucket;
  pluginsEnabledBucket?: PluginsEnabledBucket;
  flowJoUsedDays: number;
}

// ── Allowlists ─────────────────────────────────────────────────────────
// Runtime mirrors of the compile-time unions. A pin
// (tests/plane10/telemetry-usage.ts) parses src/stats/types.ts and
// src/store/types.ts and asserts these lists equal the unions member
// for member, so they cannot silently drift. Anything not listed here
// is dropped at the seam — never stored, never sent.

/** Every `AnalysisType` (src/stats/types.ts), in source order. Plugin
 *  analyses (`plugin:<id>:<id>`) are deliberately absent: counting them
 *  would need a plugin-id bucket, which is an identifier a payload
 *  must never carry. Runs of plugin analyses are not counted. */
export const TELEMETRY_ANALYSIS_TYPES: readonly string[] = [
  "descriptive-statistics",
  "compare-two-groups",
  "one-sample-t",
  "anova",
  "kruskal-wallis",
  "rm-anova",
  "friedman",
  "shapiro-wilk",
  "kolmogorov-smirnov",
  "one-sample-ks",
  "correlation",
  "linear-regression",
  "compare-slopes",
  "deming-regression",
  "area-under-curve",
  "remove-baseline",
  "nonlinear-regression",
  "simple-logistic-regression",
  "two-way-anova",
  "three-way-anova",
  "multifactor-anova",
  "multiple-t-tests",
  "nested-t-test",
  "nested-anova",
  "correlation-matrix",
  "multiple-regression",
  "multiple-logistic-regression",
  "poisson-regression",
  "principal-component-analysis",
  "k-means",
  "hierarchical-clustering",
  "spline-lowess",
  "smooth-differentiate-integrate",
  "binding-saturation",
  "binding-kinetics",
  "enzyme-inhibition",
  "dose-response-special",
  "outliers",
  "p-value-stack",
  "chi-square",
  "chi-square-gof",
  "binomial-test",
  "survival",
  "competing-risks",
  "cox",
  "mcnemar",
  "cox-proportional-hazards",
  "mixed-effects",
  "bland-altman",
  "icc",
  "kappa",
  "roc-curve",
  "frequency-distribution",
  "monte-carlo",
  "transform-data",
  "transform-concentrations",
  "normalize",
  "transpose",
  "extract-rearrange",
  "select-transform",
  "prune-rows",
  "fraction-of-total",
  "row-means-totals",
  "plot-function",
];

const ANALYSIS_TYPE_SET: ReadonlySet<string> = new Set(TELEMETRY_ANALYSIS_TYPES);

/** Every `GraphType` (src/store/types.ts), in source order. */
export const TELEMETRY_GRAPH_TYPES: readonly string[] = [
  "individual",
  "before-after",
  "box-violin",
  "mean-error",
  "column-hbars",
  "xy-scatter",
  "xy-box",
  "xy-bar",
  "xy-area",
  "xy-spikes",
  "xy-bar-scatter",
  "grouped-bars",
  "grouped-bars-scatter",
  "grouped-scatter",
  "grouped-before-after",
  "grouped-box",
  "grouped-lines",
  "grouped-stacked",
  "grouped-hbars",
  "floating-bars",
  "pie",
  "donut",
  "schild-plot",
  "logistic-curve",
  "heatmap",
  "survival",
  "competing-risks-cif",
  "pow-stacked",
  "forest-plot",
  "volcano",
  "bland-altman",
  "roc-curve",
  "observed-fitted",
  "covariance-heatmap",
  "smooth-curve",
  "estimation-plot",
  "scree-plot",
  "pca-biplot",
  "kmeans-scatter",
  "dendrogram",
  "elbow-plot",
  "silhouette-plot",
  "gap-plot",
  "monte-carlo-histogram",
  "bubble-plot",
  "histogram",
  "density-plot",
  "ridgeline-plot",
  "raincloud-plot",
  "slopegraph",
  "waterfall",
  "qq-plot",
  "residuals",
  "radar",
  "venn",
  "upset",
  "mv-strip-plot",
  "mv-summary-symbol",
  "mv-bar-strip",
  "mv-before-after-bar-strip",
  "mv-before-after-strip",
  "mv-box-whisker",
  "mv-violin",
  "mv-bar-chart",
  "flow-dot-plot",
  "flow-density-plot",
  "flow-contour-plot",
  "flow-pseudocolor-plot",
  "flow-histogram",
];

const GRAPH_TYPE_SET: ReadonlySet<string> = new Set(TELEMETRY_GRAPH_TYPES);

// ── Classifiers and buckets (pure) ─────────────────────────────────────

/** The format enum for a file name or path: only the extension of the
 *  last path segment is read, and only the enum leaves this function —
 *  the name itself is never retained by telemetry. `.tsv`/`.txt`/`.dat`/
 *  `.prn` data files and `.txt`/`.xml` table exports have no dedicated
 *  bucket and count as `other`; `.pzt` counts as `hlx`. Anything
 *  unrecognized (or not a string) is `other`. */
export function classifyFileFormat(nameOrPath: unknown): TelemetryFileFormat {
  if (typeof nameOrPath !== "string") return "other";
  const base = nameOrPath.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot < 0 || dot === base.length - 1) return "other";
  switch (base.slice(dot + 1).toLowerCase()) {
    case "csv":
      return "csv";
    case "xlsx":
      return "xlsx";
    case "pzfx":
      return "pzfx";
    case "prism":
      return "prism";
    case "hlx":
    case "pzt":
      return "hlx";
    case "pzf":
      return "pzf";
    default:
      return "other";
  }
}

/** The export-format enum for an explicit format string (the MCP
 *  table-data export's `csv|xlsx|txt|xml`, a save target's resolved
 *  format): known formats map to themselves, everything else —
 *  including image formats, which have no bucket in schema v1 and are
 *  not counted by their seams at all — is `other`. */
export function classifyExportFormat(format: unknown): TelemetryFileFormat {
  if (typeof format !== "string") return "other";
  switch (format.toLowerCase()) {
    case "csv":
    case "xlsx":
    case "pzfx":
    case "prism":
    case "hlx":
    case "pzf":
      return format.toLowerCase() as TelemetryFileFormat;
    default:
      return "other";
  }
}

/** The coarse bucket for a table's stored row count. Boundaries are
 *  exact: 100 starts `b100_1k`, 1000 starts `b1k_10k`, 10000 starts
 *  `b10k_100k`, 100000 starts `b100k_500k`, 500000 starts `gt500k`.
 *  A non-finite or negative count reads as the smallest bucket — it
 *  can only come from a default/empty table at a seam. */
export function tableSizeBucket(rowCount: unknown): TableSizeBucket {
  const n = typeof rowCount === "number" && Number.isFinite(rowCount) && rowCount > 0 ? Math.floor(rowCount) : 0;
  if (n < 100) return "lt100";
  if (n < 1000) return "b100_1k";
  if (n < 10000) return "b1k_10k";
  if (n < 100000) return "b10k_100k";
  if (n < 500000) return "b100k_500k";
  return "gt500k";
}

/** The distinct-tools bucket for a count of distinct MCP tools. */
export function mcpDistinctToolsBucket(count: unknown): McpDistinctToolsBucket {
  const n = typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (n === 0) return "0";
  if (n <= 5) return "1-5";
  if (n <= 20) return "6-20";
  return "21+";
}

/** The enabled-plugins bucket for a count of enabled plugins. */
export function pluginsEnabledBucket(count: unknown): PluginsEnabledBucket {
  const n = typeof count === "number" && Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  if (n === 0) return "0";
  if (n === 1) return "1";
  if (n <= 5) return "2-5";
  return "6+";
}

/** The coarse class for an AI provider id, or null when the id is not
 *  a known provider at all (dropped, never counted as `other`). The
 *  named classes are Anthropic, OpenAI, Google (Gemini), and local
 *  Ollama; every other known provider (Muse, OpenRouter, DeepSeek,
 *  Qwen, Kimi, GLM, and the generic OpenAI-compatible endpoint) is
 *  `other`. Model names play no part. */
export function aiProviderClass(providerId: unknown): AiProviderClass | null {
  if (typeof providerId !== "string") return null;
  if (!Object.hasOwn(AI_CHAT_PROVIDERS, providerId)) return null; // sweep 131: `in` matches prototype keys ("constructor", "toString")
  switch (providerId as AiProviderId) {
    case "anthropic":
      return "anthropic";
    case "openai":
      return "openai";
    case "gemini":
      return "google";
    case "ollama-local":
      return "ollama";
    default:
      return "other";
  }
}

/** Whether a graph type is a FlowJo (flow) graph. */
export function isFlowGraphType(graphType: unknown): boolean {
  return typeof graphType === "string" && graphType.startsWith("flow-") && GRAPH_TYPE_SET.has(graphType);
}

// ── On-device accumulator ──────────────────────────────────────────────
// One localStorage key, Lane A's queue helpers will sit beside it when
// they land. The stored shape carries ONLY allowlisted keys, counts,
// and day strings (`YYYY-MM-DD`) — never a name, path, or tool string.

export const TELEMETRY_USAGE_STORAGE_KEY = "titer.telemetry-usage-v1";

/** The marketplace store's persisted installed-plugin records
 *  (src/marketplace/store.ts `MARKETPLACE_INSTALLED_KEY`). Read
 *  synchronously at rollup time to count enabled plugins; the key is
 *  repeated here (not imported) to keep this module import-light, and
 *  a pin checks the two strings stay equal. */
const MARKETPLACE_INSTALLED_KEY = "titer.marketplace.installed.v1";

/** The persisted counters. Distinct-day fields keep the last day each
 *  class was used (`YYYY-MM-DD`, local) beside its day count, so a day
 *  counts once no matter how many times it is touched. */
export interface UsageAccumulator {
  v: 1;
  analysesRunByType: Record<string, number>;
  graphsCreatedByType: Record<string, number>;
  importsByFormat: Partial<Record<TelemetryFileFormat, number>>;
  exportsByFormat: Partial<Record<TelemetryFileFormat, number>>;
  tableSizeBuckets: Partial<Record<TableSizeBucket, number>>;
  aiLastDayByClass: Partial<Record<AiProviderClass, string>>;
  aiCountsByClass: Partial<Record<AiProviderClass, number>>;
  mcpDistinctCount: number;
  flowLastDay: string | null;
  flowJoUsedDays: number;
}

function emptyAccumulator(): UsageAccumulator {
  return {
    v: 1,
    analysesRunByType: {},
    graphsCreatedByType: {},
    importsByFormat: {},
    exportsByFormat: {},
    tableSizeBuckets: {},
    aiLastDayByClass: {},
    aiCountsByClass: {},
    mcpDistinctCount: 0,
    flowLastDay: null,
    flowJoUsedDays: 0,
  };
}

/** A stored count worth keeping: a positive safe integer, capped so a
 *  hand-poisoned store cannot smuggle an absurd magnitude downstream. */
function sanitizedCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? Math.min(value, 1_000_000_000) : 0;
}

function sanitizedCountMap(
  value: unknown,
  allowed: ReadonlySet<string>,
): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof value !== "object" || value === null || Array.isArray(value)) return out;
  for (const [key, count] of Object.entries(value as Record<string, unknown>)) {
    if (!allowed.has(key)) continue;
    const n = sanitizedCount(count);
    if (n > 0) out[key] = n;
  }
  return out;
}

const DAY_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The local calendar day of `date` as `YYYY-MM-DD` — the finest time
 *  granularity telemetry ever records. */
export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The stored accumulator, sanitized through the allowlists, or a fresh
 *  empty one when nothing (or nothing usable) is stored. Never throws. */
export function readUsageAccumulator(): UsageAccumulator {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(TELEMETRY_USAGE_STORAGE_KEY) ?? "null");
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return emptyAccumulator();
    const stored = raw as Record<string, unknown>;
    if (stored.v !== 1) return emptyAccumulator();
    const acc = emptyAccumulator();
    acc.analysesRunByType = sanitizedCountMap(stored.analysesRunByType, ANALYSIS_TYPE_SET);
    acc.graphsCreatedByType = sanitizedCountMap(stored.graphsCreatedByType, GRAPH_TYPE_SET);
    acc.importsByFormat = sanitizedCountMap(
      stored.importsByFormat,
      new Set(TELEMETRY_FILE_FORMATS),
    ) as Partial<Record<TelemetryFileFormat, number>>;
    acc.exportsByFormat = sanitizedCountMap(
      stored.exportsByFormat,
      new Set(TELEMETRY_FILE_FORMATS),
    ) as Partial<Record<TelemetryFileFormat, number>>;
    acc.tableSizeBuckets = sanitizedCountMap(
      stored.tableSizeBuckets,
      new Set(TABLE_SIZE_BUCKETS),
    ) as Partial<Record<TableSizeBucket, number>>;
    const aiCounts = sanitizedCountMap(stored.aiCountsByClass, new Set(AI_PROVIDER_CLASSES)) as Partial<
      Record<AiProviderClass, number>
    >;
    acc.aiCountsByClass = aiCounts;
    const lastDays = (typeof stored.aiLastDayByClass === "object" && stored.aiLastDayByClass !== null
      ? (stored.aiLastDayByClass as Record<string, unknown>)
      : {}) as Record<string, unknown>;
    for (const cls of AI_PROVIDER_CLASSES) {
      const day = lastDays[cls];
      // A day marker without a count (or vice versa) still counts the
      // day once: keep the marker only beside a positive count, and
      // drop a count whose marker is unusable to a fresh marker on the
      // next touch (the count itself is kept — it is only a number).
      if (typeof day === "string" && DAY_KEY_PATTERN.test(day) && (aiCounts[cls] ?? 0) > 0) {
        acc.aiLastDayByClass[cls] = day;
      }
    }
    acc.mcpDistinctCount = sanitizedCount(stored.mcpDistinctCount);
    acc.flowJoUsedDays = sanitizedCount(stored.flowJoUsedDays);
    acc.flowLastDay =
      typeof stored.flowLastDay === "string" && DAY_KEY_PATTERN.test(stored.flowLastDay) && acc.flowJoUsedDays > 0
        ? stored.flowLastDay
        : null;
    return acc;
  } catch {
    return emptyAccumulator();
  }
}

function writeUsageAccumulator(acc: UsageAccumulator): void {
  try {
    localStorage.setItem(TELEMETRY_USAGE_STORAGE_KEY, JSON.stringify(acc));
  } catch {
    // Not kept: counters are best-effort, never a product failure.
  }
}

/** Drop every queued usage counter at once (consent off, or after a
 *  successful send). Session-only distinct-tool memory goes with them.
 *  Never throws. */
export function discardUsageCounters(): void {
  try {
    localStorage.removeItem(TELEMETRY_USAGE_STORAGE_KEY);
  } catch {
    // Already gone, or storage is unavailable: nothing else to do.
  }
  mcpToolNamesThisSession.clear();
}

/** Set the usage-telemetry consent. Turning it off discards the queued
 *  counters immediately, so nothing collected under consent can be
 *  sent after the user opts out. This is the setter Lane D's
 *  Preferences toggle must call (not the raw preference setter). */
export function setUsageTelemetryConsent(on: boolean): void {
  try {
    saveTelemetryUsage(on);
    if (!on) discardUsageCounters();
  } catch {
    // Consent handling must never break the caller.
  }
}

/** Whether the accumulator holds any countable signal. */
function hasUsageSignal(acc: UsageAccumulator): boolean {
  return (
    Object.keys(acc.analysesRunByType).length > 0 ||
    Object.keys(acc.graphsCreatedByType).length > 0 ||
    Object.keys(acc.importsByFormat).length > 0 ||
    Object.keys(acc.exportsByFormat).length > 0 ||
    Object.keys(acc.tableSizeBuckets).length > 0 ||
    Object.values(acc.aiCountsByClass).some((n) => (n ?? 0) > 0) ||
    acc.mcpDistinctCount > 0 ||
    acc.flowJoUsedDays > 0
  );
}

// ── Record entry points (consent-checked, fail-silent) ─────────────────
// Every function checks consent at increment time and swallows every
// error: a telemetry failure is a silent no-op, never a product error.
// Values arrive as `unknown` from seams and are allowlist-checked here,
// so a poisoned seam value degrades to a dropped or `other` count —
// never to a leaked string.

/** MCP tool names seen this session, for distinct counting only. Held
 *  in memory solely for the app's lifetime; never persisted, never
 *  sent, never logged. After a restart the set is empty, so a tool
 *  used again re-counts — the persisted distinct count can only drift
 *  upward across restarts within one send window, which the coarse
 *  bucket (0 / 1-5 / 6-20 / 21+) absorbs. */
const mcpToolNamesThisSession = new Set<string>();
const MCP_SESSION_SET_CAP = 10_000;

/** Load, mutate, and store the accumulator when consent is on. */
function recordUsage(mutate: (acc: UsageAccumulator) => void): void {
  try {
    if (!loadTelemetryUsage()) return;
    const acc = readUsageAccumulator();
    mutate(acc);
    writeUsageAccumulator(acc);
  } catch {
    // Telemetry must never throw into product code.
  }
}

/** Count one completed analysis run. Only the 62 `AnalysisType`s count;
 *  plugin analyses and unknown strings are dropped. */
export function recordAnalysisRun(analysisType: unknown): void {
  recordUsage((acc) => {
    if (typeof analysisType !== "string" || !ANALYSIS_TYPE_SET.has(analysisType)) return;
    acc.analysesRunByType[analysisType] = (acc.analysesRunByType[analysisType] ?? 0) + 1;
  });
}

/** Count one created graph. Only the 66 `GraphType`s count; creating a
 *  FlowJo graph also marks FlowJo used for the day. */
export function recordGraphCreated(graphType: unknown, now: Date = new Date()): void {
  recordUsage((acc) => {
    if (typeof graphType !== "string" || !GRAPH_TYPE_SET.has(graphType)) return;
    acc.graphsCreatedByType[graphType] = (acc.graphsCreatedByType[graphType] ?? 0) + 1;
    if (isFlowGraphType(graphType)) markFlowDay(acc, now);
  });
}

/** Count one table opened or created, by its stored row count. */
export function recordTableOpened(rowCount: unknown): void {
  recordUsage((acc) => {
    const bucket = tableSizeBucket(rowCount);
    acc.tableSizeBuckets[bucket] = (acc.tableSizeBuckets[bucket] ?? 0) + 1;
  });
}

/** Count one successful import, by format. `nameOrPath` keeps only its
 *  extension's enum (see `classifyFileFormat`); the name is discarded. */
export function recordImport(nameOrPath: unknown): void {
  recordUsage((acc) => {
    const format = classifyFileFormat(nameOrPath);
    acc.importsByFormat[format] = (acc.importsByFormat[format] ?? 0) + 1;
  });
}

/** Count one successful export/save-as, by explicit format. */
export function recordExport(format: unknown): void {
  recordUsage((acc) => {
    const bucket = classifyExportFormat(format);
    acc.exportsByFormat[bucket] = (acc.exportsByFormat[bucket] ?? 0) + 1;
  });
}

/** Mark a distinct AI-chat day for the provider's coarse class. The
 *  same class touched twice in one local day counts once. */
export function recordAiChatProviderDay(providerId: unknown, now: Date = new Date()): void {
  recordUsage((acc) => {
    const cls = aiProviderClass(providerId);
    if (cls === null) return;
    const day = localDayKey(now);
    if (acc.aiLastDayByClass[cls] === day) return;
    acc.aiLastDayByClass[cls] = day;
    acc.aiCountsByClass[cls] = (acc.aiCountsByClass[cls] ?? 0) + 1;
  });
}

/** Count one MCP tool use toward the distinct-tools bucket. The tool
 *  name is compared in session memory only and never stored. */
export function recordMcpToolUsed(toolName: unknown): void {
  try {
    if (typeof toolName !== "string" || toolName.trim() === "") return;
    if (!loadTelemetryUsage()) return;
    if (mcpToolNamesThisSession.has(toolName)) return;
    if (mcpToolNamesThisSession.size >= MCP_SESSION_SET_CAP) return;
    mcpToolNamesThisSession.add(toolName);
    recordUsage((acc) => {
      acc.mcpDistinctCount += 1;
    });
  } catch {
    // Telemetry must never throw into product code.
  }
}

/** Mark FlowJo used for the local day (flow sample import/creation,
 *  flow graph creation, gating/transform/compensation work). */
export function recordFlowUsed(now: Date = new Date()): void {
  recordUsage((acc) => {
    markFlowDay(acc, now);
  });
}

function markFlowDay(acc: UsageAccumulator, now: Date): void {
  const day = localDayKey(now);
  if (acc.flowLastDay === day) return;
  acc.flowLastDay = day;
  acc.flowJoUsedDays += 1;
}

// ── Rollup build (the Lane A/D hand-off) ───────────────────────────────

/** How many installed plugins are currently enabled, read from the
 *  marketplace store's persisted records at rollup time. Null when the
 *  records cannot be read (no storage, legacy shape): the rollup then
 *  omits the bucket rather than guessing. Never throws. */
export function readEnabledPluginsCount(): number | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(MARKETPLACE_INSTALLED_KEY) ?? "null");
    if (!Array.isArray(raw)) return null;
    let count = 0;
    for (const record of raw as unknown[]) {
      if (
        typeof record === "object" &&
        record !== null &&
        (record as Record<string, unknown>).status === "enabled"
      ) {
        count += 1;
      }
    }
    return count;
  } catch {
    return null;
  }
}

function zeroFormats(): Record<TelemetryFileFormat, number> {
  return { csv: 0, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 0 };
}

/** Build the `usage` rollup for Lane A's payload builder, or null when
 *  there is nothing to send: consent off (which also discards the
 *  queued counters — nothing collected under consent may be sent
 *  after opt-out), or no counted signal yet. `pluginsEnabledCount`
 *  overrides the storage read when the caller (Lane D/E, which holds
 *  the live marketplace store) can supply a fresher count. Fail-silent:
 *  returns null instead of throwing. */
export function buildUsageRollup(options?: { pluginsEnabledCount?: number | null }): UsageRollup | null {
  try {
    if (!loadTelemetryUsage()) {
      discardUsageCounters();
      return null;
    }
    const acc = readUsageAccumulator();
    if (!hasUsageSignal(acc)) return null;
    const importsByFormat = zeroFormats();
    for (const format of TELEMETRY_FILE_FORMATS) importsByFormat[format] = acc.importsByFormat[format] ?? 0;
    const exportsByFormat = zeroFormats();
    for (const format of TELEMETRY_FILE_FORMATS) exportsByFormat[format] = acc.exportsByFormat[format] ?? 0;
    const tableSizeBuckets: Record<TableSizeBucket, number> = {
      lt100: 0,
      b100_1k: 0,
      b1k_10k: 0,
      b10k_100k: 0,
      b100k_500k: 0,
      gt500k: 0,
    };
    for (const bucket of TABLE_SIZE_BUCKETS) tableSizeBuckets[bucket] = acc.tableSizeBuckets[bucket] ?? 0;
    const aiChatDaysByProviderClass: Record<AiProviderClass, number> = {
      anthropic: 0,
      openai: 0,
      google: 0,
      ollama: 0,
      other: 0,
    };
    for (const cls of AI_PROVIDER_CLASSES) aiChatDaysByProviderClass[cls] = acc.aiCountsByClass[cls] ?? 0;
    const rollup: UsageRollup = {
      analysesRunByType: { ...acc.analysesRunByType },
      graphsCreatedByType: { ...acc.graphsCreatedByType },
      importsByFormat,
      exportsByFormat,
      tableSizeBuckets,
      aiChatDaysByProviderClass,
      mcpDistinctToolsBucket: mcpDistinctToolsBucket(acc.mcpDistinctCount),
      flowJoUsedDays: acc.flowJoUsedDays,
    };
    const pluginsCount =
      options?.pluginsEnabledCount !== undefined && options.pluginsEnabledCount !== null
        ? options.pluginsEnabledCount
        : options?.pluginsEnabledCount === null
          ? null
          : readEnabledPluginsCount();
    if (pluginsCount !== null && Number.isFinite(pluginsCount)) {
      rollup.pluginsEnabledBucket = pluginsEnabledBucket(pluginsCount);
    }
    return rollup;
  } catch {
    return null;
  }
}

/** Clear the counters once a payload built from them is safely
 *  queued or sent. The daily flush calls this at enqueue (ownership
 *  transfer): the queued payload then holds the counts, a failed or
 *  offline send loses nothing, and the next daily payload cannot
 *  recount the same window. Deleting a queued payload deletes its
 *  counts with it — that is the user's delete taking effect. */
export function resetUsageAfterSuccessfulSend(): void {
  discardUsageCounters();
}

/** A fixed synthetic rollup for Lane D's Preferences preview ("exactly
 *  what is sent"), shaped by the same bucket functions as real data.
 *  Counts are illustrative only; no real day is recorded. */
export function buildSampleUsageRollup(): UsageRollup {
  return {
    analysesRunByType: { "compare-two-groups": 1, anova: 2 },
    graphsCreatedByType: { individual: 3, "xy-scatter": 1 },
    importsByFormat: { csv: 2, xlsx: 0, pzfx: 1, prism: 0, hlx: 0, pzf: 0, other: 0 },
    exportsByFormat: { csv: 1, xlsx: 0, pzfx: 0, prism: 1, hlx: 0, pzf: 0, other: 0 },
    tableSizeBuckets: { lt100: 2, b100_1k: 1, b1k_10k: 0, b10k_100k: 0, b100k_500k: 0, gt500k: 0 },
    aiChatDaysByProviderClass: { anthropic: 0, openai: 1, google: 0, ollama: 2, other: 0 },
    mcpDistinctToolsBucket: mcpDistinctToolsBucket(4),
    pluginsEnabledBucket: pluginsEnabledBucket(2),
    flowJoUsedDays: 1,
  };
}

// ── Project-store observer ─────────────────────────────────────────────
// The provider wraps its dispatch with `observeTelemetryDispatch`
// (use-project-store.tsx). The observer reads only the action and the
// pre-dispatch state — the reducer stays pure, and undo/redo never
// reach the counted action types, so a creation undone and redone
// still counts once (its dispatch), never per replay.
//
// Counted:
// - `cacheAnalysisResult` — an analysis completed a run. The counted
//   type is the node's `analysisType` in pre-state; plugin analysis
//   nodes carry none and are dropped by the allowlist.
// - `create` — a graph node (its `graphType`), a table node (its row
//   count), or a flow sample node (FlowJo used).
// - `createTable` — its `data` rows (absent data = a fresh default
//   table, smallest bucket).
// - `createTableWithGraph` — the new default table (smallest bucket).
//   Its graph is NOT counted: the type is the reducer's first offered
//   type for the table, and re-deriving it here would duplicate the
//   picker's table — a known, small undercount on the ⌘N-with-graph
//   path only.
// - `cloneGraph` — each new graph/table node in the plan.
// - `load` — every table in the opened project (opened), plus FlowJo
//   used when the project holds a flow sample or flow graph.
// - `setFlowSampleTransform` / `setFlowSampleGating` /
//   `updateFlowSampleCompensation` — FlowJo used.
//
// Deliberately NOT counted (documented cuts, Plane 10 Lane B): undo/
// redo replays; `changeGraphType` (a type switch is not a creation);
// `applyWand` / `batchAnalyses` / `mergeProject` / `duplicate*` (bulk
// planner/copy swaps — counting them would need content diffing and
// would skew creation signals with file-management actions); table
// edits (`updateTable` — an opened table is counted once, at
// open/create, not per keystroke).

/** The slice of a project node the observer reads. Structural so this
 *  module never imports the store (no cycle, no React). */
export interface TelemetryNodeLike {
  type?: unknown;
  analysisType?: unknown;
  graphType?: unknown;
  data?: { rows?: unknown } | null;
}

/** The slice of a project state the observer reads. */
export interface TelemetryStateLike {
  nodes?: Record<string, TelemetryNodeLike> | null;
}

/** One counted usage fact, before allowlist checks in the recorders. */
export type TelemetryUsageEvent =
  | { kind: "analysis"; analysisType: unknown }
  | { kind: "graph"; graphType: unknown }
  | { kind: "table"; rowCount: unknown }
  | { kind: "flow" };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A table's stored row count from its `data` slice, or 0 when the
 *  shape is anything else (a fresh default table at a seam). */
function rowCountOf(data: unknown): number {
  if (!isRecord(data)) return 0;
  const rows = data.rows;
  if (Array.isArray(rows)) return rows.length;
  return typeof rows === "number" && Number.isFinite(rows) && rows > 0 ? Math.floor(rows) : 0;
}

function eventsForNode(node: TelemetryNodeLike): TelemetryUsageEvent[] {
  if (node.type === "graph") return [{ kind: "graph", graphType: node.graphType }];
  if (node.type === "table") return [{ kind: "table", rowCount: rowCountOf(node.data) }];
  if (node.type === "sample") return [{ kind: "flow" }];
  return [];
}

/** The usage events one dispatched project action represents, read
 *  against the pre-dispatch state. Pure: no storage, no consent check
 *  (the recorders check). `applyToTab` yields nothing here — the
 *  dispatch observer unwraps it first so the right tab's pre-state is
 *  used. Never throws on malformed input. */
export function telemetryEventsForAction(
  action: unknown,
  stateBefore: TelemetryStateLike | null,
): TelemetryUsageEvent[] {
  try {
    if (!isRecord(action) || typeof action.type !== "string") return [];
    switch (action.type) {
      case "cacheAnalysisResult": {
        const id = typeof action.id === "string" ? action.id : null;
        const node = id === null ? undefined : stateBefore?.nodes?.[id];
        return [{ kind: "analysis", analysisType: node?.analysisType }];
      }
      case "create": {
        return isRecord(action.node) ? eventsForNode(action.node as TelemetryNodeLike) : [];
      }
      case "createTable": {
        return [{ kind: "table", rowCount: rowCountOf(action.data) }];
      }
      case "createTableWithGraph": {
        // New default table (≤16 stored rows by construction) — the
        // smallest bucket. Its graph is cut (see the section note).
        return [{ kind: "table", rowCount: 0 }];
      }
      case "cloneGraph": {
        const nodes = isRecord(action.plan) && isRecord(action.plan.nodes) ? action.plan.nodes : {};
        return Object.values(nodes).flatMap((node) =>
          isRecord(node) ? eventsForNode(node as TelemetryNodeLike) : [],
        );
      }
      case "load": {
        const nodes = isRecord(action.nodes) ? action.nodes : {};
        const events: TelemetryUsageEvent[] = [];
        let flowUsed = false;
        for (const node of Object.values(nodes)) {
          if (!isRecord(node)) continue;
          const like = node as TelemetryNodeLike;
          events.push(...eventsForNode(like));
          if (like.type === "sample" || (like.type === "graph" && isFlowGraphType(like.graphType))) {
            flowUsed = true;
          }
        }
        if (flowUsed) events.push({ kind: "flow" });
        return events;
      }
      case "setFlowSampleTransform":
      case "setFlowSampleGating":
      case "updateFlowSampleCompensation": {
        return [{ kind: "flow" }];
      }
      default:
        return [];
    }
  } catch {
    return [];
  }
}

/** Apply observer events through the consent-checked recorders. */
export function applyTelemetryEvents(events: readonly TelemetryUsageEvent[], now: Date = new Date()): void {
  for (const event of events) {
    switch (event.kind) {
      case "analysis":
        recordAnalysisRun(event.analysisType);
        break;
      case "graph":
        recordGraphCreated(event.graphType, now);
        break;
      case "table":
        recordTableOpened(event.rowCount);
        break;
      case "flow":
        recordFlowUsed(now);
        break;
    }
  }
}

/** The slice of the tabs state the dispatch observer reads. */
export interface TelemetryTabsLike {
  tabs?: Record<string, TelemetryStateLike> | undefined;
  activeId?: unknown;
}

/** Observe one dispatched action (project action or tabs action) and
 *  record its usage events against the target tab's pre-dispatch
 *  state. Called by the provider BEFORE the real dispatch, inside its
 *  own try/catch — and fail-silent here as well. */
export function observeTelemetryDispatch(action: unknown, tabs: TelemetryTabsLike | null): void {
  try {
    if (!isRecord(action)) return;
    let inner: unknown = action;
    let tabId: string | null = typeof tabs?.activeId === "string" ? tabs.activeId : null;
    if (action.type === "applyToTab") {
      inner = action.action;
      tabId = typeof action.tabId === "string" ? action.tabId : tabId;
    }
    const stateBefore =
      tabId !== null && isRecord(tabs?.tabs) ? ((tabs.tabs as Record<string, TelemetryStateLike>)[tabId] ?? null) : null;
    applyTelemetryEvents(telemetryEventsForAction(inner, stateBefore));
  } catch {
    // Observation must never break dispatch.
  }
}
