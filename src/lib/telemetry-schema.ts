// Anonymous daily telemetry, schema v1 (plane 10, Lane A owns this module).
//
// This is the canonical contract every other lane builds to: the payload
// types, the allowlists, the builder, the strict validator, the consent
// keys, and the on-device queue. Lanes B/C accumulate counters and hand
// rollups to `buildTelemetryPayload`; Lane D wires consent UI + the daily
// send and reads the queue; Lane E owns the server endpoint (the payload
// shape here is what the server must accept — unknown fields rejected).
//
// Privacy contract, enforced by construction rather than by care:
// - Anonymous: ctx carries only coarse facts about the app binary (day,
//   platform, arch, version, OS major). There is no user/device/install
//   id field anywhere in the types, so none can be sent.
// - Allowlist-only: every field is enumerated below. The builder copies
//   only allowlisted keys with sanitized values (coerce-and-drop); the
//   validator (`assertAllowlisted`) rejects anything else outright.
// - Coarse: day granularity (never a timestamp), bucketed sizes/durations,
//   counts only. No free text, names, paths, data values, prompts, or keys.
// - Consent: both categories default OFF and are separately toggleable.
//   Absent consent in the builder is treated as OFF (fail-safe), and
//   saving OFF discards that category's queued payloads immediately.
// - Local-first: payloads wait in one inspectable localStorage queue;
//   nothing here sends. Telemetry must never crash or block the app, so
//   every storage/builder path is total (returns null/false/empty) and
//   only `assertAllowlisted` throws — for internal gates, never callers.
//
// What would NOT change a product decision was cut: per-feature timings,
// session lengths, geography, and anything needing identity to be useful.

import { preserveCorruptStoredValue } from "./stored";
import type { AnalysisType } from "../stats/types";
import type { GraphType } from "../store/types";

/** The schema version a payload carries in its `v` field. */
export const TELEMETRY_SCHEMA_VERSION = 1 as const;

/** The largest count any field may carry; bigger inputs clamp to this. */
export const MAX_COUNT = 1_000_000;

/** Small-cell suppression threshold for published aggregates (Lane E):
 *  no aggregate cell built from fewer than this many installs is shown. */
export const MIN_CELL_SIZE = 10;

/** `flowJoUsedDays` counts days, so it clamps to a month's worth. */
export const MAX_FLOWJO_DAYS = 31;

export const TELEMETRY_PLATFORMS = ["macos", "windows", "linux"] as const;
export type TelemetryPlatform = (typeof TELEMETRY_PLATFORMS)[number];

export const TELEMETRY_ARCHES = ["arm64", "x64", "other"] as const;
export type TelemetryArch = (typeof TELEMETRY_ARCHES)[number];

/** Import/export formats, coarse: the extension family, not the file. */
export const TELEMETRY_FILE_FORMATS = ["csv", "xlsx", "pzfx", "prism", "hlx", "pzf", "other"] as const;
export type TelemetryFileFormat = (typeof TELEMETRY_FILE_FORMATS)[number];

export const TABLE_SIZE_BUCKETS = ["lt100", "b100_1k", "b1k_10k", "b10k_100k", "b100k_500k", "gt500k"] as const;
export type TableSizeBucket = (typeof TABLE_SIZE_BUCKETS)[number];

/** AI chat days by provider class: which provider family was used that
 *  day, never a model name, endpoint, prompt, or response. */
export const PROVIDER_CLASSES = ["anthropic", "openai", "google", "ollama", "other"] as const;
export type ProviderClass = (typeof PROVIDER_CLASSES)[number];

export const MCP_TOOL_BUCKETS = ["0", "1-5", "6-20", "21+"] as const;
export type McpToolBucket = (typeof MCP_TOOL_BUCKETS)[number];

export const PLUGIN_BUCKETS = ["0", "1", "2-5", "6+"] as const;
export type PluginBucket = (typeof PLUGIN_BUCKETS)[number];

/** Duration buckets shared by cold starts and large opens. */
export const TIME_BUCKETS = ["lt1s", "1_2s", "2_5s", "5_10s", "gt10s"] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

/** Error classes from the existing error-log taxonomy only
 *  (`ErrorKind` in error-log.ts, plus the shell panic hook's kind). */
export const ERROR_CLASSES = ["uncaught-exception", "unhandled-rejection", "rust-panic", "other"] as const;
export type TelemetryErrorClass = (typeof ERROR_CLASSES)[number];

export const UPDATE_STAGES = ["check", "download", "install", "relaunch"] as const;
export type UpdateStage = (typeof UPDATE_STAGES)[number];

/** Every analysis type the usage rollup may name — the 62-type union in
 *  stats/types.ts, kept in step by the compile-time sync check below and
 *  by the length pin in tests/plane10/telemetry-schema.ts. */
export const ANALYSIS_TYPE_VALUES = [
  "descriptive-statistics", "compare-two-groups", "one-sample-t", "anova",
  "kruskal-wallis", "rm-anova", "friedman", "shapiro-wilk", "kolmogorov-smirnov",
  "one-sample-ks", "correlation", "linear-regression", "compare-slopes",
  "deming-regression", "area-under-curve", "remove-baseline", "nonlinear-regression",
  "simple-logistic-regression", "two-way-anova", "three-way-anova", "multifactor-anova",
  "multiple-t-tests", "nested-t-test", "nested-anova", "correlation-matrix",
  "multiple-regression", "multiple-logistic-regression", "poisson-regression",
  "principal-component-analysis", "k-means", "hierarchical-clustering",
  "spline-lowess", "smooth-differentiate-integrate", "binding-saturation",
  "binding-kinetics", "enzyme-inhibition", "dose-response-special", "outliers",
  "p-value-stack", "chi-square", "chi-square-gof", "binomial-test", "survival",
  "competing-risks", "cox", "mcnemar", "cox-proportional-hazards", "mixed-effects",
  "bland-altman", "icc", "kappa", "roc-curve", "frequency-distribution", "monte-carlo",
  "transform-data", "transform-concentrations", "normalize", "transpose",
  "extract-rearrange", "select-transform", "prune-rows", "fraction-of-total",
  "row-means-totals", "plot-function",
] as const satisfies readonly AnalysisType[];

/** Every graph type the usage rollup may name — the union in
 *  store/types.ts, kept in step the same way. */
export const GRAPH_TYPE_VALUES = [
  "individual", "before-after", "box-violin", "mean-error", "column-hbars",
  "xy-scatter", "xy-box", "xy-bar", "xy-area", "xy-spikes", "xy-bar-scatter",
  "grouped-bars", "grouped-bars-scatter", "grouped-scatter", "grouped-before-after",
  "grouped-box", "grouped-lines", "grouped-stacked", "grouped-hbars", "floating-bars",
  "pie", "donut", "schild-plot", "logistic-curve", "heatmap", "survival",
  "competing-risks-cif", "pow-stacked", "forest-plot", "volcano", "bland-altman",
  "roc-curve", "observed-fitted", "covariance-heatmap", "smooth-curve",
  "estimation-plot", "scree-plot", "pca-biplot", "kmeans-scatter", "dendrogram",
  "elbow-plot", "silhouette-plot", "gap-plot", "monte-carlo-histogram",
  "bubble-plot", "histogram", "density-plot", "ridgeline-plot", "raincloud-plot",
  "slopegraph", "waterfall", "qq-plot", "residuals", "radar", "venn", "upset", "mv-strip-plot",
  "mv-summary-symbol", "mv-bar-strip", "mv-before-after-bar-strip",
  "mv-before-after-strip", "mv-box-whisker", "mv-violin", "mv-bar-chart",
  "flow-dot-plot", "flow-density-plot", "flow-contour-plot", "flow-pseudocolor-plot",
  "flow-histogram",
] as const satisfies readonly GraphType[];

type AssertEqual<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
/** Compile-time proof the value lists above still equal the unions. */
export type AnalysisTypeValuesInSync = AssertEqual<(typeof ANALYSIS_TYPE_VALUES)[number], AnalysisType>;
export type GraphTypeValuesInSync = AssertEqual<(typeof GRAPH_TYPE_VALUES)[number], GraphType>;
const _analysisSync: AnalysisTypeValuesInSync = true;
const _graphSync: GraphTypeValuesInSync = true;
void _analysisSync;
void _graphSync;

/** Coarse facts about the app binary — the only identity-free context a
 *  payload carries. There is deliberately no id field to fill in. */
export interface TelemetryContext {
  /** `YYYY-MM-DD`, a real calendar day. Time components are rejected. */
  day: string;
  platform: TelemetryPlatform;
  arch: TelemetryArch;
  /** Normalized by the builder to `x.y.z` (a leading `v`, prerelease and
   *  build suffixes are stripped; missing segments pad with 0). */
  appVersion: string;
  /** Major OS version only (15, 11, …), or null when unknown. */
  osMajor: number | null;
}

/** Per-category consent. Both default false; each toggles independently. */
export interface TelemetryConsent {
  usage: boolean;
  reliability: boolean;
}
export type TelemetryCategory = keyof TelemetryConsent;

/** The daily usage rollup as emitted: sparse — a field is present only
 *  when it carries a nonzero count (or a valid bucket), so absence means
 *  "nothing to report", never "zero measured" for the map fields. */
export interface UsageRollup {
  analysesRunByType?: Partial<Record<AnalysisType, number>>;
  graphsCreatedByType?: Partial<Record<GraphType, number>>;
  importsByFormat?: Partial<Record<TelemetryFileFormat, number>>;
  exportsByFormat?: Partial<Record<TelemetryFileFormat, number>>;
  tableSizeBuckets?: Partial<Record<TableSizeBucket, number>>;
  aiChatDaysByProviderClass?: Partial<Record<ProviderClass, number>>;
  mcpDistinctToolsBucket?: McpToolBucket;
  pluginsEnabledBucket?: PluginBucket;
  flowJoUsedDays?: number;
}

/** One update stage's outcome counts for the day. Both keys are always
 *  present on an emitted stage (zeros allowed); an unattempted stage is
 *  absent. */
export interface UpdateStageCounts {
  ok: number;
  fail: number;
}

/** The daily reliability rollup as emitted (sparse, like usage). */
export interface ReliabilityRollup {
  sessionsStarted?: number;
  cleanExits?: number;
  crashes?: number;
  errorClasses?: Partial<Record<TelemetryErrorClass, number>>;
  /** Counts per cold-start duration bucket. */
  coldStartBucket?: Partial<Record<TimeBucket, number>>;
  /** Counts per (rows bucket, open-duration bucket). */
  largeOpenBuckets?: Partial<Record<TableSizeBucket, Partial<Record<TimeBucket, number>>>>;
  updateStages?: Partial<Record<UpdateStage, UpdateStageCounts>>;
  refusedLaunches?: number;
}

/** The one payload shape that may leave the device (schema v1). */
export interface TelemetryPayload {
  v: typeof TELEMETRY_SCHEMA_VERSION;
  day: string;
  platform: TelemetryPlatform;
  arch: TelemetryArch;
  appVersion: string;
  osMajor: number | null;
  usage?: UsageRollup;
  reliability?: ReliabilityRollup;
}

/** Rollup inputs as Lanes B/C hand them over: loosely typed on purpose.
 *  The builder sanitizes at the seam (unknown keys dropped, counts
 *  floored/clamped/dropped), so an accumulator bug cannot widen the
 *  payload — it can only lose its own data. */
export interface TelemetryRollupsInput {
  usage?: {
    analysesRunByType?: Readonly<Record<string, unknown>>;
    graphsCreatedByType?: Readonly<Record<string, unknown>>;
    importsByFormat?: Readonly<Record<string, unknown>>;
    exportsByFormat?: Readonly<Record<string, unknown>>;
    tableSizeBuckets?: Readonly<Record<string, unknown>>;
    aiChatDaysByProviderClass?: Readonly<Record<string, unknown>>;
    mcpDistinctToolsBucket?: unknown;
    pluginsEnabledBucket?: unknown;
    flowJoUsedDays?: unknown;
  };
  reliability?: {
    sessionsStarted?: unknown;
    cleanExits?: unknown;
    crashes?: unknown;
    errorClasses?: Readonly<Record<string, unknown>>;
    coldStartBucket?: Readonly<Record<string, unknown>>;
    largeOpenBuckets?: Readonly<Record<string, unknown>>;
    updateStages?: Readonly<Record<string, unknown>>;
    refusedLaunches?: unknown;
  };
}

export interface BuildTelemetryOptions {
  /** When given, only consented categories are built. When absent, both
   *  read as OFF — the fail-safe default (see the module header). */
  consent?: TelemetryConsent;
  /** The last day already sent; building for it again returns null. */
  lastSentDay?: string | null;
}

const ANALYSIS_SET: ReadonlySet<string> = new Set(ANALYSIS_TYPE_VALUES);
const GRAPH_SET: ReadonlySet<string> = new Set(GRAPH_TYPE_VALUES);
const FORMAT_SET: ReadonlySet<string> = new Set(TELEMETRY_FILE_FORMATS);
const TABLE_SIZE_SET: ReadonlySet<string> = new Set(TABLE_SIZE_BUCKETS);
const PROVIDER_SET: ReadonlySet<string> = new Set(PROVIDER_CLASSES);
const ERROR_CLASS_SET: ReadonlySet<string> = new Set(ERROR_CLASSES);
const TIME_BUCKET_SET: ReadonlySet<string> = new Set(TIME_BUCKETS);
const MCP_BUCKET_SET: ReadonlySet<string> = new Set(MCP_TOOL_BUCKETS);
const PLUGIN_BUCKET_SET: ReadonlySet<string> = new Set(PLUGIN_BUCKETS);
const UPDATE_STAGE_SET: ReadonlySet<string> = new Set(UPDATE_STAGES);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** `YYYY-MM-DD` naming a real calendar day — no time component, no
 *  overflow dates (2026-02-30), no single-digit fields. Pure. */
export function isValidTelemetryDay(day: unknown): day is string {
  if (typeof day !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (match === null) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const parsed = new Date(Date.UTC(year, month - 1, date));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === date
  );
}

/** The builder's count rule, stated once: a finite, non-negative number
 *  floors to an integer and clamps to MAX_COUNT; anything else (NaN,
 *  Infinity, negative, non-number) is dropped. Zero drops too — emitted
 *  maps and scalars are sparse. */
function sanitizeCount(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return undefined;
  const count = Math.min(MAX_COUNT, Math.floor(value));
  return count > 0 ? count : undefined;
}

/** Like sanitizeCount but keeps zero (update-stage ok/fail pairs). */
function sanitizeStageCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(MAX_COUNT, Math.floor(value));
}

/** Copies only allowlisted keys, each through the count rule. Unknown
 *  keys — free text, paths, anything — are never read out of the input. */
function sanitizeCountMap(input: unknown, allowed: ReadonlySet<string>): Record<string, number> | undefined {
  if (!isRecord(input)) return undefined;
  const out: Record<string, number> = {};
  for (const key of allowed) {
    const count = sanitizeCount(input[key]);
    if (count !== undefined) out[key] = count;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** `x.y.z` or null: strips a leading `v`, `+build`, and `-prerelease`,
 *  pads missing core segments with 0. Anything else refuses the build. */
function normalizeAppVersion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const bare = value.replace(/^v/i, "").split("+")[0] ?? "";
  const core = bare.split("-")[0] ?? "";
  const segments = core.split(".");
  if (segments.length < 1 || segments.length > 3) return null;
  const parts: string[] = [];
  for (const segment of segments) {
    if (!/^\d+$/.test(segment)) return null;
    const n = Number(segment);
    if (!Number.isSafeInteger(n)) return null;
    parts.push(String(n));
  }
  while (parts.length < 3) parts.push("0");
  return parts.join(".");
}

/** Largest osMajor the wire accepts (osMajor is a major-version
 *  number, never a build: macOS/Windows majors are two digits). The
 *  bound must match the reference ingest validator (0..40) exactly —
 *  a client-valid payload above it would be rejected at the send
 *  gate and wedge the on-device queue behind it (plane13 Lane F). */
export const MAX_OS_MAJOR = 40;

function normalizeOsMajor(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_OS_MAJOR) return null;
  return value;
}

function sanitizeUsage(input: unknown): UsageRollup | undefined {
  if (!isRecord(input)) return undefined;
  const out: UsageRollup = {};
  const analyses = sanitizeCountMap(input.analysesRunByType, ANALYSIS_SET);
  if (analyses !== undefined) out.analysesRunByType = analyses;
  const graphs = sanitizeCountMap(input.graphsCreatedByType, GRAPH_SET);
  if (graphs !== undefined) out.graphsCreatedByType = graphs;
  const imports = sanitizeCountMap(input.importsByFormat, FORMAT_SET);
  if (imports !== undefined) out.importsByFormat = imports;
  const exportsMap = sanitizeCountMap(input.exportsByFormat, FORMAT_SET);
  if (exportsMap !== undefined) out.exportsByFormat = exportsMap;
  const tables = sanitizeCountMap(input.tableSizeBuckets, TABLE_SIZE_SET);
  if (tables !== undefined) out.tableSizeBuckets = tables;
  const aiDays = sanitizeCountMap(input.aiChatDaysByProviderClass, PROVIDER_SET);
  if (aiDays !== undefined) out.aiChatDaysByProviderClass = aiDays;
  if (typeof input.mcpDistinctToolsBucket === "string" && MCP_BUCKET_SET.has(input.mcpDistinctToolsBucket)) {
    out.mcpDistinctToolsBucket = input.mcpDistinctToolsBucket as McpToolBucket;
  }
  if (typeof input.pluginsEnabledBucket === "string" && PLUGIN_BUCKET_SET.has(input.pluginsEnabledBucket)) {
    out.pluginsEnabledBucket = input.pluginsEnabledBucket as PluginBucket;
  }
  if (typeof input.flowJoUsedDays === "number" && Number.isFinite(input.flowJoUsedDays) && input.flowJoUsedDays > 0) {
    const days = Math.min(MAX_FLOWJO_DAYS, Math.floor(input.flowJoUsedDays));
    if (days > 0) out.flowJoUsedDays = days;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function sanitizeReliability(input: unknown): ReliabilityRollup | undefined {
  if (!isRecord(input)) return undefined;
  const out: ReliabilityRollup = {};
  const sessionsStarted = sanitizeCount(input.sessionsStarted);
  if (sessionsStarted !== undefined) out.sessionsStarted = sessionsStarted;
  const cleanExits = sanitizeCount(input.cleanExits);
  if (cleanExits !== undefined) out.cleanExits = cleanExits;
  const crashes = sanitizeCount(input.crashes);
  if (crashes !== undefined) out.crashes = crashes;
  const errorClasses = sanitizeCountMap(input.errorClasses, ERROR_CLASS_SET);
  if (errorClasses !== undefined) out.errorClasses = errorClasses;
  const coldStart = sanitizeCountMap(input.coldStartBucket, TIME_BUCKET_SET);
  if (coldStart !== undefined) out.coldStartBucket = coldStart;
  if (isRecord(input.largeOpenBuckets)) {
    const nested: Record<string, Record<string, number>> = {};
    for (const rowsBucket of TABLE_SIZE_BUCKETS) {
      const inner = sanitizeCountMap(input.largeOpenBuckets[rowsBucket], TIME_BUCKET_SET);
      if (inner !== undefined) nested[rowsBucket] = inner;
    }
    if (Object.keys(nested).length > 0) out.largeOpenBuckets = nested;
  }
  if (isRecord(input.updateStages)) {
    const stages: Record<string, UpdateStageCounts> = {};
    for (const stage of UPDATE_STAGES) {
      const entry = input.updateStages[stage];
      if (!isRecord(entry)) continue;
      const counts = { ok: sanitizeStageCount(entry.ok), fail: sanitizeStageCount(entry.fail) };
      if (counts.ok + counts.fail > 0) stages[stage] = counts;
    }
    if (Object.keys(stages).length > 0) out.updateStages = stages;
  }
  const refused = sanitizeCount(input.refusedLaunches);
  if (refused !== undefined) out.refusedLaunches = refused;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Builds the one daily payload, or null. Null when: the day was already
 * sent (`opts.lastSentDay`), no category is consented (absent consent
 * reads OFF), both rollups are absent/empty after sanitizing, or ctx is
 * unusable (bad day/platform/arch/version). Never throws: every input is
 * sanitized at the seam, so a poisoned accumulator loses data instead of
 * leaking it or crashing the caller. The result always satisfies
 * `assertAllowlisted` — pins in tests/plane10 assert both halves.
 */
export function buildTelemetryPayload(
  rollups: TelemetryRollupsInput,
  ctx: TelemetryContext,
  opts?: BuildTelemetryOptions,
): TelemetryPayload | null {
  try {
    if (!isRecord(rollups) || !isRecord(ctx)) return null;
    if (!isValidTelemetryDay(ctx.day)) return null;
    if (ctx.platform !== "macos" && ctx.platform !== "windows" && ctx.platform !== "linux") return null;
    if (ctx.arch !== "arm64" && ctx.arch !== "x64" && ctx.arch !== "other") return null;
    const appVersion = normalizeAppVersion(ctx.appVersion);
    if (appVersion === null) return null;
    if (opts?.lastSentDay === ctx.day) return null;
    const usage = opts?.consent?.usage === true ? sanitizeUsage(rollups.usage) : undefined;
    const reliability = opts?.consent?.reliability === true ? sanitizeReliability(rollups.reliability) : undefined;
    if (usage === undefined && reliability === undefined) return null;
    const payload: TelemetryPayload = {
      v: TELEMETRY_SCHEMA_VERSION,
      day: ctx.day,
      platform: ctx.platform,
      arch: ctx.arch,
      appVersion,
      osMajor: normalizeOsMajor(ctx.osMajor),
    };
    if (usage !== undefined) payload.usage = usage;
    if (reliability !== undefined) payload.reliability = reliability;
    return payload;
  } catch {
    return null;
  }
}

/** The table-size bucket for a row count. Invalid input (NaN, negative)
 *  reads as the smallest bucket — the caller measured *something*. */
export function tableSizeBucketForRows(rows: number): TableSizeBucket {
  if (!Number.isFinite(rows) || rows < 100) return "lt100";
  if (rows < 1_000) return "b100_1k";
  if (rows < 10_000) return "b1k_10k";
  if (rows < 100_000) return "b10k_100k";
  if (rows < 500_000) return "b100k_500k"; // sweep 131: unify with usage/reliability (<500000; 500000 is gt500k)
  return "gt500k";
}

/** The duration bucket for a millisecond span (cold starts, large opens). */
export function timeBucketForMs(ms: number): TimeBucket {
  if (!Number.isFinite(ms) || ms < 1_000) return "lt1s";
  if (ms < 2_000) return "1_2s";
  if (ms < 5_000) return "2_5s";
  if (ms < 10_000) return "5_10s";
  return "gt10s";
}

/** The distinct-MCP-tools bucket for a count of distinct tools used. */
export function mcpDistinctToolsBucketFor(count: number): McpToolBucket {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count <= 5) return "1-5";
  if (count <= 20) return "6-20";
  return "21+";
}

/** The enabled-plugins bucket for a count of enabled plugins. */
export function pluginsEnabledBucketFor(count: number): PluginBucket {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count === 1) return "1";
  if (count <= 5) return "2-5";
  return "6+";
}

/** The provider-class bucket for an `AiProviderId` (ai-providers.ts):
 *  anthropic/openai keep their names, gemini reads as its vendor
 *  (`google`), ollama-local as `ollama`; every other shipped provider
 *  (muse, openrouter, deepseek, qwen, kimi, glm, custom-openai) and any
 *  unknown id reads as `other` — the class never widens beyond the five. */
export function providerClassForProviderId(providerId: string): ProviderClass {
  switch (providerId) {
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

const PAYLOAD_KEYS: ReadonlySet<string> = new Set(["v", "day", "platform", "arch", "appVersion", "osMajor", "usage", "reliability"]);
const USAGE_KEYS: ReadonlySet<string> = new Set([
  "analysesRunByType",
  "graphsCreatedByType",
  "importsByFormat",
  "exportsByFormat",
  "tableSizeBuckets",
  "aiChatDaysByProviderClass",
  "mcpDistinctToolsBucket",
  "pluginsEnabledBucket",
  "flowJoUsedDays",
]);
const RELIABILITY_KEYS: ReadonlySet<string> = new Set([
  "sessionsStarted",
  "cleanExits",
  "crashes",
  "errorClasses",
  "coldStartBucket",
  "largeOpenBuckets",
  "updateStages",
  "refusedLaunches",
]);

function fail(path: string, why: string): never {
  // Structural messages only: the path is from this module's own field
  // names, never interpolated from the (untrusted) payload.
  throw new Error(`telemetry payload rejected at ${path}: ${why}`);
}

function checkKeys(record: Record<string, unknown>, allowed: ReadonlySet<string>, path: string): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) fail(path, "unknown key");
  }
}

/** A valid emitted count: integer in 1..MAX_COUNT (sparse maps/scalars
 *  never carry zero — the builder prunes it, the validator demands it). */
function checkSparseCount(value: unknown, path: string): void {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_COUNT) {
    fail(path, "count must be an integer in 1..1000000");
  }
}

function checkSparseMap(value: unknown, allowed: ReadonlySet<string>, path: string): void {
  if (!isRecord(value)) fail(path, "must be an object");
  const keys = Object.keys(value);
  if (keys.length === 0) fail(path, "must not be empty");
  for (const key of keys) {
    if (!allowed.has(key)) fail(path, "unknown key");
    checkSparseCount(value[key], path);
  }
}

function checkUsage(value: unknown): void {
  if (!isRecord(value)) fail("usage", "must be an object");
  if (Object.keys(value).length === 0) fail("usage", "must not be empty");
  checkKeys(value, USAGE_KEYS, "usage");
  if ("analysesRunByType" in value) checkSparseMap(value.analysesRunByType, ANALYSIS_SET, "usage.analysesRunByType");
  if ("graphsCreatedByType" in value) checkSparseMap(value.graphsCreatedByType, GRAPH_SET, "usage.graphsCreatedByType");
  if ("importsByFormat" in value) checkSparseMap(value.importsByFormat, FORMAT_SET, "usage.importsByFormat");
  if ("exportsByFormat" in value) checkSparseMap(value.exportsByFormat, FORMAT_SET, "usage.exportsByFormat");
  if ("tableSizeBuckets" in value) checkSparseMap(value.tableSizeBuckets, TABLE_SIZE_SET, "usage.tableSizeBuckets");
  if ("aiChatDaysByProviderClass" in value) {
    checkSparseMap(value.aiChatDaysByProviderClass, PROVIDER_SET, "usage.aiChatDaysByProviderClass");
  }
  if ("mcpDistinctToolsBucket" in value) {
    const bucket = value.mcpDistinctToolsBucket;
    if (typeof bucket !== "string" || !MCP_BUCKET_SET.has(bucket)) fail("usage.mcpDistinctToolsBucket", "unknown bucket");
  }
  if ("pluginsEnabledBucket" in value) {
    const bucket = value.pluginsEnabledBucket;
    if (typeof bucket !== "string" || !PLUGIN_BUCKET_SET.has(bucket)) fail("usage.pluginsEnabledBucket", "unknown bucket");
  }
  if ("flowJoUsedDays" in value) {
    const days = value.flowJoUsedDays;
    if (typeof days !== "number" || !Number.isInteger(days) || days < 1 || days > MAX_FLOWJO_DAYS) {
      fail("usage.flowJoUsedDays", "must be an integer in 1..31");
    }
  }
}

function checkReliability(value: unknown): void {
  if (!isRecord(value)) fail("reliability", "must be an object");
  if (Object.keys(value).length === 0) fail("reliability", "must not be empty");
  checkKeys(value, RELIABILITY_KEYS, "reliability");
  for (const scalar of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
    if (scalar in value) checkSparseCount(value[scalar], `reliability.${scalar}`);
  }
  if ("errorClasses" in value) checkSparseMap(value.errorClasses, ERROR_CLASS_SET, "reliability.errorClasses");
  if ("coldStartBucket" in value) checkSparseMap(value.coldStartBucket, TIME_BUCKET_SET, "reliability.coldStartBucket");
  if ("largeOpenBuckets" in value) {
    const nested = value.largeOpenBuckets;
    if (!isRecord(nested) || Object.keys(nested).length === 0) fail("reliability.largeOpenBuckets", "must be a non-empty object");
    for (const rowsBucket of Object.keys(nested)) {
      if (!TABLE_SIZE_SET.has(rowsBucket)) fail("reliability.largeOpenBuckets", "unknown key");
      checkSparseMap(nested[rowsBucket], TIME_BUCKET_SET, "reliability.largeOpenBuckets");
    }
  }
  if ("updateStages" in value) {
    const stages = value.updateStages;
    if (!isRecord(stages) || Object.keys(stages).length === 0) fail("reliability.updateStages", "must be a non-empty object");
    for (const stage of Object.keys(stages)) {
      if (!UPDATE_STAGE_SET.has(stage)) fail("reliability.updateStages", "unknown key");
      const entry = stages[stage];
      if (!isRecord(entry)) fail("reliability.updateStages", "stage must be an object");
      checkKeys(entry, new Set(["ok", "fail"]), "reliability.updateStages");
      if (!("ok" in entry) || !("fail" in entry)) fail("reliability.updateStages", "stage needs ok and fail");
      for (const outcome of ["ok", "fail"] as const) {
        const count = entry[outcome];
        if (typeof count !== "number" || !Number.isInteger(count) || count < 0 || count > MAX_COUNT) {
          fail("reliability.updateStages", "stage counts must be integers in 0..1000000");
        }
      }
    }
  }
}

/**
 * The strict gate (internal use; Lane E mirrors it server-side): throws on
 * ANY deviation from schema v1 — unknown or missing keys at any level,
 * wrong types, non-enum strings, non-integer/out-of-range counts, empty
 * rollups, a timestamped day. Builder output always passes. Messages name
 * only this module's own field paths, never payload values, so a rejection
 * is safe to log. Throws by design — callers on the app path must not call
 * this unguarded (the queue helpers below catch it).
 */
export function assertAllowlisted(payload: unknown): asserts payload is TelemetryPayload {
  if (!isRecord(payload)) fail("payload", "must be an object");
  checkKeys(payload, PAYLOAD_KEYS, "payload");
  if (payload.v !== TELEMETRY_SCHEMA_VERSION) fail("v", "must be 1");
  if (!isValidTelemetryDay(payload.day)) fail("day", "must be a YYYY-MM-DD calendar day");
  if (payload.platform !== "macos" && payload.platform !== "windows" && payload.platform !== "linux") {
    fail("platform", "unknown platform");
  }
  if (payload.arch !== "arm64" && payload.arch !== "x64" && payload.arch !== "other") {
    fail("arch", "unknown arch");
  }
  if (typeof payload.appVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(payload.appVersion)) {
    fail("appVersion", "must be x.y.z");
  }
  if (!("osMajor" in payload)) fail("osMajor", "must be present (number or null)");
  const osMajor = payload.osMajor;
  if (osMajor !== null && (typeof osMajor !== "number" || !Number.isInteger(osMajor) || osMajor < 0 || osMajor > MAX_OS_MAJOR)) {
    fail("osMajor", "must be an integer in 0..40 or null");
  }
  const hasUsage = "usage" in payload;
  const hasReliability = "reliability" in payload;
  if (!hasUsage && !hasReliability) fail("payload", "must carry usage and/or reliability");
  if (hasUsage) checkUsage(payload.usage);
  if (hasReliability) checkReliability(payload.reliability);
}

// ── Consent ──────────────────────────────────────────────────────────────
// Follows the preferences.ts pattern (a "1"/"0" localStorage key, never
// throws) with one difference: the defaults are OFF. Nothing is consented
// until the user turns it on, per category, in Preferences (Lane D).

export const TELEMETRY_USAGE_KEY = "titer.telemetry-usage";

/** The localStorage key for reliability-report consent (default off). */
export const TELEMETRY_RELIABILITY_KEY = "titer.telemetry-reliability";

/** The event dispatched after a consent change, so collectors re-read. */
export const TELEMETRY_CONSENT_CHANGED_EVENT = "titer:telemetry-consent-changed";

/** Both categories' consent — false/false until the user opts in. */
export function loadTelemetryConsent(): TelemetryConsent {
  try {
    return {
      usage: localStorage.getItem(TELEMETRY_USAGE_KEY) === "1",
      reliability: localStorage.getItem(TELEMETRY_RELIABILITY_KEY) === "1",
    };
  } catch {
    return { usage: false, reliability: false };
  }
}

/**
 * Persists the given categories and dispatches the change event. Saving
 * a category OFF also discards that category's queued payloads at once
 * (stop collection AND drop what is waiting) — the discard is part of
 * saving, not a step Lane D can forget. Never throws.
 */
export function saveTelemetryConsent(consent: Partial<TelemetryConsent>): void {
  try {
    if ("usage" in consent) localStorage.setItem(TELEMETRY_USAGE_KEY, consent.usage === true ? "1" : "0");
    if ("reliability" in consent) {
      localStorage.setItem(TELEMETRY_RELIABILITY_KEY, consent.reliability === true ? "1" : "0");
    }
  } catch {
    // Not kept: the next launch reads the previous choice.
  }
  if (consent.usage === false) discardQueuedTelemetryCategory("usage");
  if (consent.reliability === false) discardQueuedTelemetryCategory("reliability");
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TELEMETRY_CONSENT_CHANGED_EVENT));
}

// ── The queue ────────────────────────────────────────────────────────────
// One localStorage key holds the whole on-device state: the unsent
// payloads plus the last sent day. The user can inspect it (Preferences
// shows it via Lane D) and delete it (`clearTelemetryQueue`). Rollup
// accumulators for the in-progress day are Lanes B/C's, not this queue —
// only finished daily payloads wait here. Every helper is total: corrupt
// or poisoned stored bytes load as empty (the original preserved under
// the corrupt-backup key, per stored.ts) and invalid entries drop.

/** The one localStorage key for the telemetry queue envelope. */
export const TELEMETRY_QUEUE_KEY = "titer.telemetry-queue-v1";

/** At most this many daily payloads wait unsent (one per day, ~a month
 *  offline); older ones drop first when the cap is exceeded. */
export const MAX_QUEUED_PAYLOADS = 31;

export interface TelemetryQueueState {
  v: typeof TELEMETRY_SCHEMA_VERSION;
  lastSentDay: string | null;
  payloads: TelemetryPayload[];
}

function emptyQueueState(): TelemetryQueueState {
  return { v: TELEMETRY_SCHEMA_VERSION, lastSentDay: null, payloads: [] };
}

function tryPayload(value: unknown): TelemetryPayload | null {
  try {
    assertAllowlisted(value);
    return value;
  } catch {
    return null;
  }
}

/** The queue state: valid payloads only (poisoned entries dropped), a
 *  valid last-sent day or null. Never throws. */
export function loadTelemetryQueueState(): TelemetryQueueState {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(TELEMETRY_QUEUE_KEY);
    if (raw === null) return emptyQueueState();
    const saved: unknown = JSON.parse(raw);
    if (!isRecord(saved) || saved.v !== TELEMETRY_SCHEMA_VERSION || !Array.isArray(saved.payloads)) {
      preserveCorruptStoredValue(TELEMETRY_QUEUE_KEY, raw);
      return emptyQueueState();
    }
    const payloads: TelemetryPayload[] = [];
    for (const entry of saved.payloads) {
      const payload = tryPayload(entry);
      if (payload !== null && !payloads.some((p) => p.day === payload.day)) payloads.push(payload);
    }
    // Sweep 131: queue order is day order, whatever order storage held
    // (a hand-edited or raced write could send days out of order and
    // move lastSentDay backwards). Sort before the cap so the newest
    // days are the ones kept.
    payloads.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    return {
      v: TELEMETRY_SCHEMA_VERSION,
      lastSentDay: isValidTelemetryDay(saved.lastSentDay) ? saved.lastSentDay : null,
      payloads: payloads.slice(-MAX_QUEUED_PAYLOADS),
    };
  } catch {
    if (raw !== null) preserveCorruptStoredValue(TELEMETRY_QUEUE_KEY, raw);
    return emptyQueueState();
  }
}

/** Persists the queue, re-validating every entry (invalid ones drop,
 *  days dedupe, the cap keeps the newest). Never throws. Returns false
 *  when the write itself failed (e.g. storage quota) so callers that
 *  transfer ownership to the queued payload can keep their copy. */
export function saveTelemetryQueueState(state: TelemetryQueueState): boolean {
  try {
    const payloads: TelemetryPayload[] = [];
    for (const entry of state.payloads) {
      const payload = tryPayload(entry);
      if (payload !== null && !payloads.some((p) => p.day === payload.day)) payloads.push(payload);
    }
    payloads.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0)); // sweep 131, see load
    const clean: TelemetryQueueState = {
      v: TELEMETRY_SCHEMA_VERSION,
      lastSentDay: isValidTelemetryDay(state.lastSentDay) ? state.lastSentDay : null,
      payloads: payloads.slice(-MAX_QUEUED_PAYLOADS),
    };
    localStorage.setItem(TELEMETRY_QUEUE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    // Not kept: the day simply rebuilds tomorrow.
    return false;
  }
}

/** The queued payloads, oldest first. Never throws. */
export function loadTelemetryQueue(): TelemetryPayload[] {
  return loadTelemetryQueueState().payloads;
}

/**
 * Queues one finished daily payload. False (never a throw) when the
 * payload fails the gate, its day is already queued, or its day was
 * already sent. Lane D calls this once per day at most.
 */
export function enqueueTelemetryPayload(payload: TelemetryPayload): boolean {
  try {
    if (tryPayload(payload) === null) return false;
    const state = loadTelemetryQueueState();
    if (state.lastSentDay !== null && payload.day <= state.lastSentDay) return false; // sweep 131: already-sent days never re-queue
    if (state.payloads.some((p) => p.day === payload.day)) return false;
    state.payloads.push(payload);
    // Only report success once the payload is actually persisted: the
    // flush drains the usage accumulator on a true here, and a failed
    // write would erase the only copy of those counts.
    return saveTelemetryQueueState(state);
  } catch {
    return false;
  }
}

/** Records a day as sent (Lane D, after a successful POST) and drops it
 *  from the queue. An invalid day string is ignored. Never throws. */
export function markTelemetryDaySent(day: string): void {
  if (!isValidTelemetryDay(day)) return;
  const state = loadTelemetryQueueState();
  // Sweep 131: lastSentDay only moves forward — marking an older queued
  // day sent (out-of-order drain) must not reopen newer sent days.
  if (state.lastSentDay === null || day > state.lastSentDay) state.lastSentDay = day;
  state.payloads = state.payloads.filter((p) => p.day !== day);
  saveTelemetryQueueState(state);
}

/** Deletes the whole queue envelope — every waiting payload and the
 *  last-sent marker. This is the user's "delete my queued telemetry". */
export function clearTelemetryQueue(): void {
  try {
    localStorage.removeItem(TELEMETRY_QUEUE_KEY);
  } catch {
    // Nothing kept is nothing queued: already deleted as far as sends go.
  }
}

/**
 * Discards one category from every queued payload: mixed payloads lose
 * just that rollup; payloads carrying only it are removed entirely.
 * Called by `saveTelemetryConsent` when a category turns off.
 */
export function discardQueuedTelemetryCategory(category: TelemetryCategory): void {
  try {
    const state = loadTelemetryQueueState();
    if (state.payloads.length === 0) return;
    state.payloads = state.payloads.flatMap((payload) => {
      const stripped: TelemetryPayload = { ...payload };
      delete stripped[category];
      return stripped.usage !== undefined || stripped.reliability !== undefined ? [stripped] : [];
    });
    saveTelemetryQueueState(state);
  } catch {
    // Best effort: a failed discard leaves the queue loadable next launch.
  }
}

/** Deletes one queued payload by day (the queue viewer's per-item
 *  delete). By day, never by position: the displayed list can be stale
 *  (a send may have removed an earlier row since render), and a
 *  position-based delete would then remove the wrong day — possibly
 *  the only copy of its usage counts. Unknown day is a no-op.
 *  Never throws. */
export function deleteTelemetryQueueItem(day: string): void {
  try {
    const state = loadTelemetryQueueState();
    const before = state.payloads.length;
    state.payloads = state.payloads.filter((p) => p.day !== day);
    if (state.payloads.length === before) return;
    saveTelemetryQueueState(state);
  } catch {
    // Best effort: the queue stays loadable next launch either way.
  }
}

/** The last day already sent, or null. Never throws. */
export function loadTelemetryLastSentDay(): string | null {
  return loadTelemetryQueueState().lastSentDay;
}

// ── The sample (Lane D's "exactly what is sent" preview) ─────────────────

/**
 * A real sample payload, built by the same builder from synthetic
 * rollups and a fixed synthetic day — so the Preferences preview shows
 * the true shape (every field present, sparse like a real day), never a
 * hand-written lookalike. Built fresh on each call.
 */
export function buildSampleTelemetryPayload(): TelemetryPayload {
  const sample = buildTelemetryPayload(
    {
      usage: {
        analysesRunByType: { anova: 2, "descriptive-statistics": 5 },
        graphsCreatedByType: { "xy-scatter": 3, "box-violin": 1 },
        importsByFormat: { csv: 4, pzfx: 1 },
        exportsByFormat: { xlsx: 2 },
        tableSizeBuckets: { lt100: 4, b1k_10k: 1 },
        aiChatDaysByProviderClass: { anthropic: 1, ollama: 1 },
        mcpDistinctToolsBucket: "1-5",
        pluginsEnabledBucket: "0",
        flowJoUsedDays: 1,
      },
      reliability: {
        sessionsStarted: 3,
        cleanExits: 3,
        crashes: 0,
        errorClasses: { "unhandled-rejection": 1 },
        coldStartBucket: { lt1s: 2, "1_2s": 1 },
        largeOpenBuckets: { b10k_100k: { "2_5s": 1 } },
        updateStages: { check: { ok: 1, fail: 0 } },
        refusedLaunches: 1,
      },
    },
    { day: "2026-01-01", platform: "macos", arch: "arm64", appVersion: "2.4.0", osMajor: 15 },
    { consent: { usage: true, reliability: true } },
  );
  if (sample === null) throw new Error("telemetry sample payload failed to build");
  return sample;
}

/** The sample payload, built once at import (the builder is pure). */
export const SAMPLE_TELEMETRY_PAYLOAD: TelemetryPayload = buildSampleTelemetryPayload();
