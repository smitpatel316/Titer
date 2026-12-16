// Anonymous daily telemetry schema v1 (Round 10): the one allowlist every
// telemetry lane builds to, so payloads compose and the server can reject
// anything outside this file. Lane A owns this module; lanes B/C/D/E code
// against buildTelemetryPayload / assertAllowlisted and must not invent
// fields or endpoints.
//
// Privacy contract (non-negotiable): no identifier of any kind (no user,
// device, or install ID, no account, no fingerprint); counts and coarse
// buckets only — never free text, file names or paths, project/table/column
// names, data values, keys, or AI prompts/responses. Every builder below
// copies only the enumerated fields and drops everything else, so poisoned
// input cannot leak into a payload. assertAllowlisted throws on any
// unknown key or malformed value; the builder runs it before returning and
// fails silent (null) instead — telemetry must never throw to its caller.

import type { AnalysisType } from "../stats/types";
import type { GraphType } from "../store/types";

/** The one payload key holding the queued daily aggregates on-device. */
export const TELEMETRY_QUEUE_KEY = "titer.telemetry.queue.v1";
/** The rollup accumulator lanes B/C write counters into. */
export const TELEMETRY_ROLLUPS_KEY = "titer.telemetry.rollups.v1";
/** The last day a payload was sent (≤1 send/day is Lane E's send path). */
export const TELEMETRY_LAST_SENT_KEY = "titer.telemetry.last-sent.v1";

export type TelemetryCategory = "usage" | "reliability";

export type TelemetryPlatform = "macos" | "windows" | "linux";
export type TelemetryArch = "arm64" | "x64" | "other";

export const TELEMETRY_PLATFORMS: readonly TelemetryPlatform[] = ["macos", "windows", "linux"];
export const TELEMETRY_ARCHES: readonly TelemetryArch[] = ["arm64", "x64", "other"];

/** The 62 AnalysisTypes (src/stats/types.ts) — a runtime copy for the
 *  allowlist, pinned against the source union by the plane10 test. */
export const ANALYSIS_TYPE_KEYS: readonly AnalysisType[] = [
  "descriptive-statistics", "compare-two-groups", "one-sample-t", "anova", "kruskal-wallis",
  "rm-anova", "friedman", "shapiro-wilk", "kolmogorov-smirnov", "one-sample-ks",
  "correlation", "linear-regression", "compare-slopes", "deming-regression", "area-under-curve",
  "remove-baseline", "nonlinear-regression", "simple-logistic-regression", "two-way-anova",
  "three-way-anova", "multifactor-anova", "multiple-t-tests", "nested-t-test", "nested-anova",
  "correlation-matrix", "multiple-regression", "multiple-logistic-regression", "poisson-regression",
  "principal-component-analysis", "k-means", "hierarchical-clustering", "spline-lowess",
  "smooth-differentiate-integrate", "binding-saturation", "binding-kinetics", "enzyme-inhibition",
  "dose-response-special", "outliers", "p-value-stack", "chi-square", "chi-square-gof",
  "binomial-test", "survival", "competing-risks", "cox", "mcnemar",
  "cox-proportional-hazards", "mixed-effects", "bland-altman", "roc-curve", "frequency-distribution",
  "monte-carlo", "transform-data", "transform-concentrations", "normalize", "transpose",
  "extract-rearrange", "select-transform", "prune-rows", "fraction-of-total", "row-means-totals",
  "plot-function",
];

/** The GraphType union (src/store/types.ts), pinned the same way. */
export const GRAPH_TYPE_KEYS: readonly GraphType[] = [
  "individual", "before-after", "box-violin", "mean-error", "column-hbars",
  "xy-scatter", "xy-box", "xy-bar", "xy-area", "xy-spikes", "xy-bar-scatter",
  "grouped-bars", "grouped-bars-scatter", "grouped-scatter", "grouped-before-after",
  "grouped-box", "grouped-lines", "grouped-stacked", "grouped-hbars", "floating-bars",
  "pie", "donut", "schild-plot", "logistic-curve", "heatmap", "survival",
  "competing-risks-cif", "pow-stacked", "forest-plot", "volcano", "bland-altman",
  "roc-curve", "observed-fitted", "covariance-heatmap", "smooth-curve", "estimation-plot",
  "scree-plot", "pca-biplot", "kmeans-scatter", "dendrogram", "elbow-plot", "silhouette-plot",
  "gap-plot", "monte-carlo-histogram", "bubble-plot", "histogram", "density-plot",
  "ridgeline-plot", "raincloud-plot", "slopegraph", "waterfall", "qq-plot", "residuals",
  "mv-strip-plot", "mv-summary-symbol", "mv-bar-strip", "mv-before-after-bar-strip",
  "mv-before-after-strip", "mv-box-whisker", "mv-violin", "mv-bar-chart",
  "flow-dot-plot", "flow-density-plot", "flow-contour-plot", "flow-pseudocolor-plot",
  "flow-histogram",
];

export const IMPORT_FORMAT_KEYS = ["csv", "xlsx", "pzfx", "prism", "hlx", "pzf", "other"] as const;
export type ImportFormatKey = (typeof IMPORT_FORMAT_KEYS)[number];

export const TABLE_SIZE_BUCKETS = ["lt100", "b100_1k", "b1k_10k", "b10k_100k", "b100k_500k", "gt500k"] as const;
export type TableSizeBucket = (typeof TABLE_SIZE_BUCKETS)[number];

export const AI_PROVIDER_CLASSES = ["anthropic", "openai", "google", "ollama", "other"] as const;
export type AiProviderClass = (typeof AI_PROVIDER_CLASSES)[number];

export const MCP_TOOL_BUCKETS = ["0", "1-5", "6-20", "21+"] as const;
export type McpToolBucket = (typeof MCP_TOOL_BUCKETS)[number];

export const PLUGIN_BUCKETS = ["0", "1", "2-5", "6+"] as const;
export type PluginBucket = (typeof PLUGIN_BUCKETS)[number];

/** Scrubbed error classes only — the error-log taxonomy (ErrorKind in
 *  error-log.ts) plus "other" for anything that fits neither. Never a
 *  message, name, or path. */
export const ERROR_CLASS_KEYS = ["uncaught-exception", "unhandled-rejection", "other"] as const;
export type ErrorClassKey = (typeof ERROR_CLASS_KEYS)[number];

export const COLD_START_BUCKETS = ["lt1s", "1_2s", "2_5s", "5_10s", "gt10s"] as const;
export type ColdStartBucket = (typeof COLD_START_BUCKETS)[number];
export type TimeBucket = ColdStartBucket;

export const UPDATE_STAGES = ["check", "download", "install", "relaunch"] as const;
export type UpdateStage = (typeof UPDATE_STAGES)[number];

export interface UsageRollup {
  analysesRunByType?: Partial<Record<AnalysisType, number>>;
  graphsCreatedByType?: Partial<Record<GraphType, number>>;
  importsByFormat?: Record<ImportFormatKey, number>;
  exportsByFormat?: Record<ImportFormatKey, number>;
  tableSizeBuckets?: Record<TableSizeBucket, number>;
  aiChatDaysByProviderClass?: Record<AiProviderClass, number>;
  mcpDistinctToolsBucket?: McpToolBucket;
  pluginsEnabledBucket?: PluginBucket;
  flowJoUsedDays?: number;
}

export interface ReliabilityRollup {
  sessionsStarted?: number;
  cleanExits?: number;
  crashes?: number;
  errorClasses?: Partial<Record<ErrorClassKey, number>>;
  coldStartBucket?: Partial<Record<ColdStartBucket, number>>;
  largeOpenBuckets?: Partial<Record<TableSizeBucket, Partial<Record<TimeBucket, number>>>>;
  updateStages?: Partial<Record<UpdateStage, { ok?: number; fail?: number }>>;
  refusedLaunches?: number;
}

export interface TelemetryRollups {
  usage?: UsageRollup;
  reliability?: ReliabilityRollup;
}

export interface TelemetryPayload {
  v: 1;
  day: string;
  platform: TelemetryPlatform;
  arch: TelemetryArch;
  appVersion: string;
  osMajor: number | null;
  usage?: UsageRollup;
  reliability?: ReliabilityRollup;
}

export interface TelemetryContext {
  day: string;
  platform: TelemetryPlatform;
  arch: TelemetryArch;
  appVersion: string;
  osMajor: number | null;
  consented: { usage: boolean; reliability: boolean };
  lastSentDay?: string | null;
}

// ── Sanitizers: the only path from rollup input into a payload ──────────

const MAX_COUNT = 1_000_000_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A count kept only when it is a finite number: floored and clamped to
 *  [0, MAX_COUNT]. Anything else (string, NaN, infinity) reads as 0. */
function clampCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(MAX_COUNT, Math.max(0, Math.floor(value)));
}

/** An open map (analysis/graph/error keys): only allowlisted keys survive,
 *  each with a clamped count. An unknown key — a file path, a name, free
 *  text — is dropped, never copied. */
function sanitizeCountMap(
  value: unknown,
  allowed: readonly string[],
): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined;
  const allow = new Set(allowed);
  const out: Record<string, number> = {};
  for (const key of Object.keys(value)) {
    if (allow.has(key)) out[key] = clampCount(value[key]);
  }
  return out;
}

/** A fixed-key map (formats, size buckets, provider classes): every
 *  enumerated key is always present in the output, defaulting to 0. */
function sanitizeFixedMap<T extends string>(
  value: unknown,
  keys: readonly T[],
): Record<T, number> | undefined {
  if (!isRecord(value)) return undefined;
  const out = {} as Record<T, number>;
  for (const key of keys) out[key] = clampCount(value[key]);
  return out;
}

function sanitizeEnum<T extends string>(value: unknown, allowed: readonly T[]): T | undefined {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : undefined;
}

export function sanitizeUsageRollup(value: unknown): UsageRollup | undefined {
  if (!isRecord(value)) return undefined;
  const out: UsageRollup = {};
  const analyses = sanitizeCountMap(value.analysesRunByType, ANALYSIS_TYPE_KEYS);
  if (analyses !== undefined) out.analysesRunByType = analyses as UsageRollup["analysesRunByType"];
  const graphs = sanitizeCountMap(value.graphsCreatedByType, GRAPH_TYPE_KEYS);
  if (graphs !== undefined) out.graphsCreatedByType = graphs as UsageRollup["graphsCreatedByType"];
  const imports = sanitizeFixedMap(value.importsByFormat, IMPORT_FORMAT_KEYS);
  if (imports !== undefined) out.importsByFormat = imports;
  const exportsByFormat = sanitizeFixedMap(value.exportsByFormat, IMPORT_FORMAT_KEYS);
  if (exportsByFormat !== undefined) out.exportsByFormat = exportsByFormat;
  const tables = sanitizeFixedMap(value.tableSizeBuckets, TABLE_SIZE_BUCKETS);
  if (tables !== undefined) out.tableSizeBuckets = tables;
  const ai = sanitizeFixedMap(value.aiChatDaysByProviderClass, AI_PROVIDER_CLASSES);
  if (ai !== undefined) out.aiChatDaysByProviderClass = ai;
  const mcp = sanitizeEnum(value.mcpDistinctToolsBucket, MCP_TOOL_BUCKETS);
  if (mcp !== undefined) out.mcpDistinctToolsBucket = mcp;
  const plugins = sanitizeEnum(value.pluginsEnabledBucket, PLUGIN_BUCKETS);
  if (plugins !== undefined) out.pluginsEnabledBucket = plugins;
  if ("flowJoUsedDays" in value) out.flowJoUsedDays = clampCount(value.flowJoUsedDays);
  return out;
}

export function sanitizeReliabilityRollup(value: unknown): ReliabilityRollup | undefined {
  if (!isRecord(value)) return undefined;
  const out: ReliabilityRollup = {};
  for (const field of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
    if (field in value) out[field] = clampCount(value[field]);
  }
  const errors = sanitizeCountMap(value.errorClasses, ERROR_CLASS_KEYS);
  if (errors !== undefined) out.errorClasses = errors as ReliabilityRollup["errorClasses"];
  const cold = sanitizeCountMap(value.coldStartBucket, COLD_START_BUCKETS);
  if (cold !== undefined) out.coldStartBucket = cold as ReliabilityRollup["coldStartBucket"];
  if (isRecord(value.largeOpenBuckets)) {
    const rows: Record<string, Record<string, number>> = {};
    for (const rowKey of TABLE_SIZE_BUCKETS) {
      const inner = sanitizeCountMap(value.largeOpenBuckets[rowKey], COLD_START_BUCKETS);
      if (inner !== undefined) rows[rowKey] = inner;
    }
    out.largeOpenBuckets = rows as ReliabilityRollup["largeOpenBuckets"];
  }
  if (isRecord(value.updateStages)) {
    const stages: ReliabilityRollup["updateStages"] = {};
    for (const stage of UPDATE_STAGES) {
      const raw = value.updateStages[stage];
      if (!isRecord(raw)) continue;
      const entry: { ok?: number; fail?: number } = {};
      if ("ok" in raw) entry.ok = clampCount(raw.ok);
      if ("fail" in raw) entry.fail = clampCount(raw.fail);
      stages[stage] = entry;
    }
    out.updateStages = stages;
  }
  return out;
}

/** Both categories, sanitized field-by-field. A category survives only
 *  when its input was a record; its contents are rebuilt from the
 *  allowlist, so nothing outside this file's enumerations can pass. */
export function sanitizeTelemetryRollups(value: unknown): TelemetryRollups {
  if (!isRecord(value)) return {};
  const out: TelemetryRollups = {};
  const usage = sanitizeUsageRollup(value.usage);
  if (usage !== undefined) out.usage = usage;
  const reliability = sanitizeReliabilityRollup(value.reliability);
  if (reliability !== undefined) out.reliability = reliability;
  return out;
}

// ── Validation ──────────────────────────────────────────────────────────

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const VERSION_PATTERN = /^\d+\.\d+\.\d+$/;

/** A real calendar day in YYYY-MM-DD form (day granularity is the finest
 *  timestamp telemetry ever carries). */
export function isValidTelemetryDay(day: unknown): day is string {
  if (typeof day !== "string") return false;
  const match = DAY_PATTERN.exec(day);
  if (!match) return false;
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return false;
  const parsed = new Date(Date.UTC(Number(match[1]), month - 1, date));
  return parsed.getUTCFullYear() === Number(match[1]) && parsed.getUTCMonth() === month - 1 && parsed.getUTCDate() === date;
}

function fail(reason: string): never {
  throw new Error(`invalid telemetry payload: ${reason}`);
}

function assertCount(value: unknown, where: string): void {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    fail(`${where} must be a non-negative integer count`);
  }
}

function assertCountMap(value: unknown, allowed: readonly string[], where: string): void {
  if (!isRecord(value)) fail(`${where} must be an object`);
  const allow = new Set<string>(allowed);
  for (const [key, count] of Object.entries(value)) {
    if (!allow.has(key)) fail(`${where} has unknown key ${JSON.stringify(key)}`);
    assertCount(count, `${where}.${key}`);
  }
}

function assertFixedMap(value: unknown, keys: readonly string[], where: string): void {
  if (!isRecord(value)) fail(`${where} must be an object`);
  for (const key of Object.keys(value)) {
    if (!(keys as readonly string[]).includes(key)) fail(`${where} has unknown key ${JSON.stringify(key)}`);
  }
  for (const key of keys) {
    if (!(key in value)) fail(`${where} is missing ${key}`);
    assertCount(value[key], `${where}.${key}`);
  }
}

const USAGE_KEYS = new Set([
  "analysesRunByType", "graphsCreatedByType", "importsByFormat", "exportsByFormat",
  "tableSizeBuckets", "aiChatDaysByProviderClass", "mcpDistinctToolsBucket",
  "pluginsEnabledBucket", "flowJoUsedDays",
]);
const RELIABILITY_KEYS = new Set([
  "sessionsStarted", "cleanExits", "crashes", "errorClasses", "coldStartBucket",
  "largeOpenBuckets", "updateStages", "refusedLaunches",
]);

function assertUsage(value: unknown): void {
  if (!isRecord(value)) fail("usage must be an object");
  for (const key of Object.keys(value)) if (!USAGE_KEYS.has(key)) fail(`usage has unknown field ${JSON.stringify(key)}`);
  if (value.analysesRunByType !== undefined) assertCountMap(value.analysesRunByType, ANALYSIS_TYPE_KEYS, "usage.analysesRunByType");
  if (value.graphsCreatedByType !== undefined) assertCountMap(value.graphsCreatedByType, GRAPH_TYPE_KEYS, "usage.graphsCreatedByType");
  if (value.importsByFormat !== undefined) assertFixedMap(value.importsByFormat, IMPORT_FORMAT_KEYS, "usage.importsByFormat");
  if (value.exportsByFormat !== undefined) assertFixedMap(value.exportsByFormat, IMPORT_FORMAT_KEYS, "usage.exportsByFormat");
  if (value.tableSizeBuckets !== undefined) assertFixedMap(value.tableSizeBuckets, TABLE_SIZE_BUCKETS, "usage.tableSizeBuckets");
  if (value.aiChatDaysByProviderClass !== undefined) assertFixedMap(value.aiChatDaysByProviderClass, AI_PROVIDER_CLASSES, "usage.aiChatDaysByProviderClass");
  if (value.mcpDistinctToolsBucket !== undefined && !(MCP_TOOL_BUCKETS as readonly string[]).includes(String(value.mcpDistinctToolsBucket))) fail("usage.mcpDistinctToolsBucket is not a known bucket");
  if (value.pluginsEnabledBucket !== undefined && !(PLUGIN_BUCKETS as readonly string[]).includes(String(value.pluginsEnabledBucket))) fail("usage.pluginsEnabledBucket is not a known bucket");
  if (value.flowJoUsedDays !== undefined) assertCount(value.flowJoUsedDays, "usage.flowJoUsedDays");
}

function assertReliability(value: unknown): void {
  if (!isRecord(value)) fail("reliability must be an object");
  for (const key of Object.keys(value)) if (!RELIABILITY_KEYS.has(key)) fail(`reliability has unknown field ${JSON.stringify(key)}`);
  for (const field of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
    if (value[field] !== undefined) assertCount(value[field], `reliability.${field}`);
  }
  if (value.errorClasses !== undefined) assertCountMap(value.errorClasses, ERROR_CLASS_KEYS, "reliability.errorClasses");
  if (value.coldStartBucket !== undefined) assertCountMap(value.coldStartBucket, COLD_START_BUCKETS, "reliability.coldStartBucket");
  if (value.largeOpenBuckets !== undefined) {
    if (!isRecord(value.largeOpenBuckets)) fail("reliability.largeOpenBuckets must be an object");
    for (const [rowKey, inner] of Object.entries(value.largeOpenBuckets)) {
      if (!(TABLE_SIZE_BUCKETS as readonly string[]).includes(rowKey)) fail(`reliability.largeOpenBuckets has unknown key ${JSON.stringify(rowKey)}`);
      assertCountMap(inner, COLD_START_BUCKETS, `reliability.largeOpenBuckets.${rowKey}`);
    }
  }
  if (value.updateStages !== undefined) {
    if (!isRecord(value.updateStages)) fail("reliability.updateStages must be an object");
    for (const [stage, entry] of Object.entries(value.updateStages)) {
      if (!(UPDATE_STAGES as readonly string[]).includes(stage)) fail(`reliability.updateStages has unknown stage ${JSON.stringify(stage)}`);
      if (!isRecord(entry)) fail(`reliability.updateStages.${stage} must be an object`);
      for (const key of Object.keys(entry)) {
        if (key !== "ok" && key !== "fail") fail(`reliability.updateStages.${stage} has unknown field ${JSON.stringify(key)}`);
        assertCount(entry[key], `reliability.updateStages.${stage}.${key}`);
      }
    }
  }
}

/** Refuse any payload outside the v1 allowlist: unknown keys at any depth,
 *  malformed versions/days, non-count values. Internal use (builder,
 *  queue); throws by design — callers in telemetry paths catch and fail
 *  silent. The server is expected to enforce the same shape. */
export function assertAllowlisted(payload: unknown): asserts payload is TelemetryPayload {
  if (!isRecord(payload)) fail("payload must be an object");
  const topKeys = new Set(["v", "day", "platform", "arch", "appVersion", "osMajor", "usage", "reliability"]);
  for (const key of Object.keys(payload)) if (!topKeys.has(key)) fail(`unknown top-level field ${JSON.stringify(key)}`);
  if (payload.v !== 1) fail("v must be 1");
  if (!isValidTelemetryDay(payload.day)) fail("day must be a YYYY-MM-DD calendar day");
  if (!(TELEMETRY_PLATFORMS as readonly string[]).includes(String(payload.platform))) fail("platform is not macos/windows/linux");
  if (!(TELEMETRY_ARCHES as readonly string[]).includes(String(payload.arch))) fail("arch is not arm64/x64/other");
  if (typeof payload.appVersion !== "string" || !VERSION_PATTERN.test(payload.appVersion)) fail("appVersion must be x.y.z");
  if (payload.osMajor !== null && !(typeof payload.osMajor === "number" && Number.isSafeInteger(payload.osMajor) && payload.osMajor >= 0)) fail("osMajor must be a non-negative integer or null");
  if (payload.usage !== undefined) assertUsage(payload.usage);
  if (payload.reliability !== undefined) assertReliability(payload.reliability);
  if (payload.usage === undefined && payload.reliability === undefined) fail("payload carries neither usage nor reliability");
}

// ── Builder ─────────────────────────────────────────────────────────────

/** Build one day's payload from rollups + context, or null when nothing
 *  may be sent: both categories unconsented/absent, the day already sent,
 *  or the context itself malformed. Only consented categories are copied,
 *  rebuilt through the sanitizers; the result is re-checked by
 *  assertAllowlisted and any failure also reads null — the builder never
 *  throws to its caller. */
export function buildTelemetryPayload(rollups: TelemetryRollups, ctx: TelemetryContext): TelemetryPayload | null {
  try {
    if (!isRecord(ctx) || !isRecord(rollups)) return null;
    if (!isValidTelemetryDay(ctx.day)) return null;
    if (ctx.lastSentDay != null && ctx.lastSentDay === ctx.day) return null;
    if (!(TELEMETRY_PLATFORMS as readonly string[]).includes(ctx.platform)) return null;
    if (!(TELEMETRY_ARCHES as readonly string[]).includes(ctx.arch)) return null;
    if (typeof ctx.appVersion !== "string" || !VERSION_PATTERN.test(ctx.appVersion)) return null;
    const clean = sanitizeTelemetryRollups(rollups);
    const payload: TelemetryPayload = {
      v: 1,
      day: ctx.day,
      platform: ctx.platform,
      arch: ctx.arch,
      appVersion: ctx.appVersion,
      osMajor: ctx.osMajor ?? null,
    };
    if (ctx.consented?.usage && clean.usage !== undefined) payload.usage = clean.usage;
    if (ctx.consented?.reliability && clean.reliability !== undefined) payload.reliability = clean.reliability;
    if (payload.usage === undefined && payload.reliability === undefined) return null;
    assertAllowlisted(payload);
    return payload;
  } catch {
    return null;
  }
}

/** A made-of-ones example rollup, for the "exactly what is sent" preview
 *  when this machine has collected nothing yet. Built through the same
 *  builder as a real payload. */
export const EXAMPLE_TELEMETRY_ROLLUPS: TelemetryRollups = {
  usage: {
    analysesRunByType: { anova: 1, correlation: 1 },
    graphsCreatedByType: { individual: 1 },
    importsByFormat: { csv: 1, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 0 },
    exportsByFormat: { csv: 0, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 1 },
    tableSizeBuckets: { lt100: 1, b100_1k: 0, b1k_10k: 0, b10k_100k: 0, b100k_500k: 0, gt500k: 0 },
    aiChatDaysByProviderClass: { anthropic: 0, openai: 0, google: 0, ollama: 0, other: 0 },
    mcpDistinctToolsBucket: "1-5",
    pluginsEnabledBucket: "0",
    flowJoUsedDays: 0,
  },
  reliability: {
    sessionsStarted: 1,
    cleanExits: 1,
    crashes: 0,
    errorClasses: { other: 0 },
    coldStartBucket: { lt1s: 1 },
    largeOpenBuckets: { b1k_10k: { "2_5s": 0 } },
    updateStages: { check: { ok: 1, fail: 0 } },
    refusedLaunches: 0,
  },
};

/** The labeled example payload (both categories consented) for previews. */
export function buildSampleTelemetryPayload(ctx: TelemetryContext): TelemetryPayload | null {
  return buildTelemetryPayload(EXAMPLE_TELEMETRY_ROLLUPS, { ...ctx, consented: { usage: true, reliability: true }, lastSentDay: null });
}

// ── On-device storage: queue + rollup accumulator (never throws) ───────

function storage(): { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void } | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson(key: string): unknown {
  try {
    const raw = storage()?.getItem(key) ?? null;
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    storage()?.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** The queued payloads waiting on this machine, allowlist-checked on the
 *  way out: a stored entry that fails validation is dropped, so the queue
 *  viewer and the sender only ever see well-formed payloads. */
export function loadTelemetryQueue(): TelemetryPayload[] {
  const raw = readJson(TELEMETRY_QUEUE_KEY);
  if (!Array.isArray(raw)) return [];
  const out: TelemetryPayload[] = [];
  for (const entry of raw) {
    try {
      assertAllowlisted(entry);
      out.push(entry);
    } catch {
      // Dropped: corrupt or hand-edited storage never reaches the sender.
    }
  }
  return out;
}

/** Most queued days retained on-device; past this the (≤1/day) sender is
 *  not keeping up and new payloads refuse rather than pile up. */
export const TELEMETRY_QUEUE_MAX = 31;

/** Queue one validated payload. Returns false (and queues nothing) when
 *  the payload is outside the allowlist or the queue is already full. */
export function enqueueTelemetryPayload(payload: unknown): boolean {
  try {
    assertAllowlisted(payload);
  } catch {
    return false;
  }
  const queue = loadTelemetryQueue();
  if (queue.length >= TELEMETRY_QUEUE_MAX) return false;
  queue.push(payload);
  return writeJson(TELEMETRY_QUEUE_KEY, queue);
}

/** Delete the queued payload at `index` (the queue viewer's per-item
 *  delete). Out-of-range is a no-op. Never throws. */
export function deleteTelemetryQueueItem(index: number): void {
  const queue = loadTelemetryQueue();
  if (!Number.isInteger(index) || index < 0 || index >= queue.length) return;
  queue.splice(index, 1);
  writeJson(TELEMETRY_QUEUE_KEY, queue);
}

/** Delete every queued payload. Never throws. */
export function clearTelemetryQueue(): void {
  writeJson(TELEMETRY_QUEUE_KEY, []);
}

/** Discard one category from every queued payload: the category is
 *  stripped, and a payload left with neither category is removed. This is
 *  the toggle-off path — queued data for a category the user just turned
 *  off must not be sent. Returns how many payloads changed or were
 *  removed. Never throws. */
export function discardTelemetryCategoryFromQueue(category: TelemetryCategory): number {
  const queue = loadTelemetryQueue();
  let affected = 0;
  const next: TelemetryPayload[] = [];
  for (const payload of queue) {
    if (payload[category] === undefined) {
      next.push(payload);
      continue;
    }
    affected++;
    const stripped: TelemetryPayload = { ...payload };
    delete stripped[category];
    if (stripped.usage !== undefined || stripped.reliability !== undefined) next.push(stripped);
  }
  if (affected > 0) writeJson(TELEMETRY_QUEUE_KEY, next);
  return affected;
}

/** The on-device rollup accumulator, sanitized on the way out so a
 *  hand-edited or corrupt store cannot smuggle fields into a payload. */
export function loadTelemetryRollups(): TelemetryRollups {
  return sanitizeTelemetryRollups(readJson(TELEMETRY_ROLLUPS_KEY));
}

/** Persist the rollup accumulator (sanitized first). Never throws. */
export function saveTelemetryRollups(rollups: TelemetryRollups): void {
  writeJson(TELEMETRY_ROLLUPS_KEY, sanitizeTelemetryRollups(rollups));
}

/** Drop one category from the accumulator — the toggle-off companion to
 *  discardTelemetryCategoryFromQueue. Never throws. */
export function clearTelemetryRollupCategory(category: TelemetryCategory): void {
  const rollups = loadTelemetryRollups();
  delete rollups[category];
  writeJson(TELEMETRY_ROLLUPS_KEY, rollups);
}

/** The day the last payload was sent, or null when none was. */
export function loadTelemetryLastSentDay(): string | null {
  const raw = readJson(TELEMETRY_LAST_SENT_KEY);
  return isValidTelemetryDay(raw) ? raw : null;
}

/** Record that `day` was sent (the ≤1/day throttle's memory). */
export function markTelemetrySent(day: string): void {
  if (isValidTelemetryDay(day)) writeJson(TELEMETRY_LAST_SENT_KEY, day);
}
