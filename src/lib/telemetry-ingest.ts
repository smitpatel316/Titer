// Telemetry ingest: the REFERENCE server validator + aggregator for the
// privacy-safe daily telemetry payload (shared schema v1, Round 10 Lane E).
//
// Where production code lives: the channel worker (Cloudflare, serving
// titer.smitpatel.net) lives OUTSIDE this repo — see
// docs/telemetry-ingest-server.md. This module is the in-repo reference
// implementation the worker port must match, and the conformance tests
// (tests/plane10/ingest.ts) run against it here. It is pure: no I/O, no
// clock reads except through parameters, no header access at all.
//
// Privacy contract (non-negotiable, mirrors the client schema):
// - Allowlist-only: unknown fields at ANY nesting level reject the whole
//   payload. No free text, no names/paths/values can pass, because every
//   accepted value is an enum, a version/day string matching a strict
//   pattern, or a bounded integer count.
// - No identity: there is no user/device/install ID field to accept, and
//   the handler never reads headers — the rate-limit key is passed in
//   transiently by the host and never stored with a payload (see
//   RateLimiter and the spec doc's honest note on that tension).
// - Fail-closed validation: any malformed, oversized, or poisoned payload
//   is rejected whole; nothing partial is aggregated.
import { findDuplicateJsonKeys } from "./telemetry-audit";
import {
  MCP_TOOL_BUCKETS,
  PLUGIN_BUCKETS,
  TABLE_SIZE_BUCKETS,
  TELEMETRY_ARCHES,
  TELEMETRY_ERROR_CLASSES,
  TELEMETRY_FILE_FORMATS,
  TELEMETRY_MAX_COUNT,
  TELEMETRY_MAX_FLOWJO_DAYS,
  TELEMETRY_MAX_OS_MAJOR,
  TELEMETRY_MIN_CELL_SIZE,
  TELEMETRY_PLATFORMS,
  TELEMETRY_PROVIDER_CLASSES,
  TELEMETRY_SCHEMA_VERSION,
  TELEMETRY_UPDATE_STAGES,
  TIME_BUCKETS,
} from "./telemetry-constants";

/** Largest flowJoUsedDays the wire accepts: distinct days in a daily
 *  window cannot exceed one month's worth. Mirrors MAX_FLOWJO_DAYS in
 *  telemetry-schema.ts — the client never emits more, so a larger
 *  value is poison skewing aggregates, not a real report (plane13
 *  Lane F). Zero stays accepted (pinned leniency, tests/plane10). */
export const MAX_FLOWJO_DAYS = TELEMETRY_MAX_FLOWJO_DAYS;

/** Runtime mirror of `AnalysisType` (src/stats/types.ts, 62 members).
 *  Duplicated on purpose: the server must not import app types, and a
 *  future union member fails CLOSED here (rejected) until this list is
 *  extended — the plane10 ingest test re-derives the union from source
 *  and fails if the two drift. */
export const ANALYSIS_TYPE_KEYS: readonly string[] = [
  "descriptive-statistics", "compare-two-groups", "one-sample-t", "anova",
  "kruskal-wallis", "rm-anova", "friedman", "shapiro-wilk",
  "kolmogorov-smirnov", "one-sample-ks", "correlation", "linear-regression",
  "compare-slopes", "deming-regression", "area-under-curve", "remove-baseline",
  "nonlinear-regression", "simple-logistic-regression", "two-way-anova",
  "three-way-anova", "multifactor-anova", "multiple-t-tests", "nested-t-test",
  "nested-anova", "correlation-matrix", "multiple-regression",
  "multiple-logistic-regression", "poisson-regression",
  "principal-component-analysis", "k-means", "hierarchical-clustering",
  "spline-lowess", "smooth-differentiate-integrate", "binding-saturation",
  "binding-kinetics", "enzyme-inhibition", "dose-response-special", "outliers",
  "p-value-stack", "chi-square", "chi-square-gof", "binomial-test", "survival",
  "competing-risks", "cox", "mcnemar", "cox-proportional-hazards",
  "mixed-effects", "bland-altman", "meta-analysis", "nca-pk", "drug-synergy", "icc", "kappa", "roc-curve", "frequency-distribution",
  "monte-carlo", "transform-data", "transform-concentrations", "normalize",
  "transpose", "extract-rearrange", "select-transform", "prune-rows",
  "fraction-of-total", "row-means-totals", "plot-function",
];

/** Runtime mirror of `GraphType` (src/store/types.ts). Same fail-closed
 *  drift rule as ANALYSIS_TYPE_KEYS above. */
export const GRAPH_TYPE_KEYS: readonly string[] = [
  "individual", "before-after", "box-violin", "mean-error", "column-hbars",
  "xy-scatter", "xy-box", "xy-bar", "xy-area", "xy-spikes", "xy-bar-scatter",
  "grouped-bars", "grouped-bars-scatter", "grouped-scatter",
  "grouped-before-after", "grouped-box", "grouped-lines", "grouped-stacked",
  "grouped-hbars", "floating-bars", "pie", "donut", "schild-plot",
  "logistic-curve", "heatmap", "survival", "competing-risks-cif",
  "pow-stacked", "forest-plot", "volcano", "bland-altman", "roc-curve",
  "observed-fitted", "covariance-heatmap", "synergy-heatmap", "smooth-curve", "estimation-plot",
  "scree-plot", "pca-biplot", "kmeans-scatter", "dendrogram", "elbow-plot",
  "silhouette-plot", "gap-plot", "monte-carlo-histogram", "bubble-plot",
  "histogram", "density-plot", "ridgeline-plot", "raincloud-plot",
  "slopegraph", "waterfall", "qq-plot", "residuals", "radar", "venn", "upset", "mv-strip-plot",
  "mv-summary-symbol", "mv-bar-strip", "mv-before-after-bar-strip",
  "mv-before-after-strip", "mv-box-whisker", "mv-violin", "mv-bar-chart",
  "flow-dot-plot", "flow-density-plot", "flow-contour-plot",
  "flow-pseudocolor-plot", "flow-histogram",
];

/** Error classes: the error-log taxonomy (src/lib/error-log.ts `ErrorKind`)
 *  plus one coarse `other` bucket. Lane C maps every captured error onto
 *  one of these before counting — raw error names/messages never travel. */
export const ERROR_CLASS_KEYS: readonly string[] = TELEMETRY_ERROR_CLASSES;

const PLATFORMS = new Set<string>(TELEMETRY_PLATFORMS);
const ARCHES = new Set<string>(TELEMETRY_ARCHES);
const IMPORT_FORMATS = TELEMETRY_FILE_FORMATS;

const AI_PROVIDER_CLASSES = TELEMETRY_PROVIDER_CLASSES;
const MCP_BUCKETS = new Set<string>(MCP_TOOL_BUCKETS);
const PLUGIN_BUCKETS_SET = new Set<string>(PLUGIN_BUCKETS);
const COLD_START_BUCKETS = TIME_BUCKETS;
const ROWS_BUCKETS = TABLE_SIZE_BUCKETS;

const UPDATE_STAGES = TELEMETRY_UPDATE_STAGES;

/** Hard ceilings. A legitimate daily rollup is a few KB and counts in the
 *  hundreds; anything near these bounds is poison or a bug, rejected. */
export const MAX_PAYLOAD_BYTES = 16_384;
export const MAX_COUNT = TELEMETRY_MAX_COUNT;
export const MAX_MAP_KEYS = 128;

/** Raw payloads are deleted server-side within this many days; only
 *  aggregates survive. Boundary: a record exactly 30 days old is kept,
 *  31 days old is purged (see purgeRawRecords). */
export const RAW_RETENTION_DAYS = 30;

/** Small-cell suppression threshold: no aggregate cell backed by fewer
 *  than this many installs is published or shown in any view. */
export const SMALL_CELL_MIN_INSTALLS = TELEMETRY_MIN_CELL_SIZE;

export interface UsageRollup {
  analysesRunByType?: Record<string, number>;
  graphsCreatedByType?: Record<string, number>;
  importsByFormat?: Record<string, number>;
  exportsByFormat?: Record<string, number>;
  tableSizeBuckets?: Record<string, number>;
  aiChatDaysByProviderClass?: Record<string, number>;
  mcpDistinctToolsBucket?: string;
  pluginsEnabledBucket?: string;
  flowJoUsedDays?: number;
}

export interface ReliabilityRollup {
  sessionsStarted?: number;
  cleanExits?: number;
  crashes?: number;
  errorClasses?: Record<string, number>;
  coldStartBucket?: Record<string, number>;
  largeOpenBuckets?: Record<string, Record<string, number>>;
  updateStages?: Record<string, { ok: number; fail: number }>;
  refusedLaunches?: number;
}

export interface TelemetryPayload {
  v: typeof TELEMETRY_SCHEMA_VERSION;
  day: string;
  platform: string;
  arch: string;
  appVersion: string;
  osMajor: number | null;
  usage?: UsageRollup;
  reliability?: ReliabilityRollup;
}

export type ValidationResult =
  | { ok: true; payload: TelemetryPayload }
  | { ok: false; errors: string[] };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isCount(v: unknown): v is number {
  return typeof v === "number" && Number.isSafeInteger(v) && v >= 0 && v <= MAX_COUNT;
}

const DAY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const VERSION_RE = /^\d+\.\d+\.\d+$/;

/** Strict YYYY-MM-DD with a real calendar date (2026-02-30 rejects). */
export function isValidDay(day: unknown): day is string {
  if (typeof day !== "string") return false;
  const m = DAY_RE.exec(day);
  if (!m) return false;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/** Day arithmetic on YYYY-MM-DD strings (UTC, no Date objects leak out). */
export function addDays(day: string, delta: number): string {
  const [y, mo, d] = day.split("-").map(Number);
  const dt = new Date(Date.UTC(y!, mo! - 1, d! + delta));
  const p = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
}

const TOP_KEYS = new Set(["v", "day", "platform", "arch", "appVersion", "osMajor", "usage", "reliability"]);
const USAGE_KEYS = new Set([
  "analysesRunByType", "graphsCreatedByType", "importsByFormat", "exportsByFormat",
  "tableSizeBuckets", "aiChatDaysByProviderClass", "mcpDistinctToolsBucket",
  "pluginsEnabledBucket", "flowJoUsedDays",
]);
const RELIABILITY_KEYS = new Set([
  "sessionsStarted", "cleanExits", "crashes", "errorClasses", "coldStartBucket",
  "largeOpenBuckets", "updateStages", "refusedLaunches",
]);

function checkCountMap(
  value: unknown, allowedKeys: ReadonlySet<string>, path: string, errors: string[],
): boolean {
  if (!isRecord(value)) { errors.push(`${path}: not an object`); return false; }
  const keys = Object.keys(value);
  if (keys.length > MAX_MAP_KEYS) { errors.push(`${path}: too many keys (${keys.length})`); return false; }
  let good = true;
  for (const k of keys) {
    if (!allowedKeys.has(k)) { errors.push(`${path}: unknown key ${JSON.stringify(k)}`); good = false; }
    else if (!isCount(value[k])) { errors.push(`${path}.${k}: not a bounded count`); good = false; }
  }
  return good;
}

function checkFixedMap(
  value: unknown, fixedKeys: readonly string[], path: string, errors: string[],
): boolean {
  return checkCountMap(value, new Set(fixedKeys), path, errors);
}

/** Validate one decoded JSON body against shared schema v1. Pure and
 *  total: never throws; every secret-shaped or free-text input is either
 *  an unknown key, a bad enum, or a non-count in a count slot — all
 *  reject. `byteLength`, when supplied by the host from Content-Length,
 *  is checked against MAX_PAYLOAD_BYTES before anything else. */
export function validateTelemetryPayload(body: unknown, byteLength?: number): ValidationResult {
  const errors: string[] = [];
  if (byteLength !== undefined && byteLength > MAX_PAYLOAD_BYTES) {
    return { ok: false, errors: [`payload too large: ${byteLength} bytes (max ${MAX_PAYLOAD_BYTES})`] };
  }
  if (!isRecord(body)) return { ok: false, errors: ["payload: not an object"] };
  for (const k of Object.keys(body)) {
    if (!TOP_KEYS.has(k)) errors.push(`payload: unknown field ${JSON.stringify(k)}`);
  }
  if (body.v !== TELEMETRY_SCHEMA_VERSION) errors.push(`v: must be ${TELEMETRY_SCHEMA_VERSION}`);
  if (!isValidDay(body.day)) errors.push("day: must be a real YYYY-MM-DD date");
  if (typeof body.platform !== "string" || !PLATFORMS.has(body.platform)) errors.push("platform: bad enum");
  if (typeof body.arch !== "string" || !ARCHES.has(body.arch)) errors.push("arch: bad enum");
  if (typeof body.appVersion !== "string" || !VERSION_RE.test(body.appVersion)) errors.push("appVersion: must be x.y.z");
  if (!(body.osMajor === null || (typeof body.osMajor === "number" && Number.isSafeInteger(body.osMajor) && body.osMajor >= 0 && body.osMajor <= TELEMETRY_MAX_OS_MAJOR))) {
    errors.push(`osMajor: must be null or an integer 0..${TELEMETRY_MAX_OS_MAJOR}`);
  }
  if (body.usage !== undefined) {
    if (!isRecord(body.usage)) errors.push("usage: not an object");
    else {
      for (const k of Object.keys(body.usage)) if (!USAGE_KEYS.has(k)) errors.push(`usage: unknown field ${JSON.stringify(k)}`);
      const u = body.usage;
      if (u.analysesRunByType !== undefined) checkCountMap(u.analysesRunByType, new Set(ANALYSIS_TYPE_KEYS), "usage.analysesRunByType", errors);
      if (u.graphsCreatedByType !== undefined) checkCountMap(u.graphsCreatedByType, new Set(GRAPH_TYPE_KEYS), "usage.graphsCreatedByType", errors);
      if (u.importsByFormat !== undefined) checkFixedMap(u.importsByFormat, IMPORT_FORMATS, "usage.importsByFormat", errors);
      if (u.exportsByFormat !== undefined) checkFixedMap(u.exportsByFormat, IMPORT_FORMATS, "usage.exportsByFormat", errors);
      if (u.tableSizeBuckets !== undefined) checkFixedMap(u.tableSizeBuckets, TABLE_SIZE_BUCKETS, "usage.tableSizeBuckets", errors);
      if (u.aiChatDaysByProviderClass !== undefined) checkFixedMap(u.aiChatDaysByProviderClass, AI_PROVIDER_CLASSES, "usage.aiChatDaysByProviderClass", errors);
      if (u.mcpDistinctToolsBucket !== undefined && !(typeof u.mcpDistinctToolsBucket === "string" && MCP_BUCKETS.has(u.mcpDistinctToolsBucket))) errors.push("usage.mcpDistinctToolsBucket: bad enum");
      if (u.pluginsEnabledBucket !== undefined && !(typeof u.pluginsEnabledBucket === "string" && PLUGIN_BUCKETS_SET.has(u.pluginsEnabledBucket))) errors.push("usage.pluginsEnabledBucket: bad enum");
      if (u.flowJoUsedDays !== undefined && !(typeof u.flowJoUsedDays === "number" && Number.isSafeInteger(u.flowJoUsedDays) && u.flowJoUsedDays >= 0 && u.flowJoUsedDays <= MAX_FLOWJO_DAYS)) errors.push("usage.flowJoUsedDays: not a bounded count");
    }
  }
  if (body.reliability !== undefined) {
    if (!isRecord(body.reliability)) errors.push("reliability: not an object");
    else {
      for (const k of Object.keys(body.reliability)) if (!RELIABILITY_KEYS.has(k)) errors.push(`reliability: unknown field ${JSON.stringify(k)}`);
      const r = body.reliability;
      for (const f of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
        if (r[f] !== undefined && !isCount(r[f])) errors.push(`reliability.${f}: not a bounded count`);
      }
      if (r.errorClasses !== undefined) checkCountMap(r.errorClasses, new Set(ERROR_CLASS_KEYS), "reliability.errorClasses", errors);
      if (r.coldStartBucket !== undefined) checkFixedMap(r.coldStartBucket, COLD_START_BUCKETS, "reliability.coldStartBucket", errors);
      if (r.largeOpenBuckets !== undefined) {
        // Nested rows-bucket -> time-bucket -> count (canonical schema).
        if (!isRecord(r.largeOpenBuckets)) errors.push("reliability.largeOpenBuckets: not an object");
        else {
          for (const [rows, inner] of Object.entries(r.largeOpenBuckets)) {
            if (!(ROWS_BUCKETS as readonly string[]).includes(rows)) {
              errors.push(`reliability.largeOpenBuckets: unknown key ${JSON.stringify(rows)}`);
            } else {
              checkCountMap(inner, new Set(TIME_BUCKETS), `reliability.largeOpenBuckets.${rows}`, errors);
            }
          }
        }
      }
      if (r.updateStages !== undefined) {
        if (!isRecord(r.updateStages)) errors.push("reliability.updateStages: not an object");
        else {
          for (const k of Object.keys(r.updateStages)) {
            if (!(UPDATE_STAGES as readonly string[]).includes(k)) { errors.push(`reliability.updateStages: unknown stage ${JSON.stringify(k)}`); continue; }
            const stage = r.updateStages[k];
            if (!isRecord(stage)) { errors.push(`reliability.updateStages.${k}: not an object`); continue; }
            for (const sk of Object.keys(stage)) if (sk !== "ok" && sk !== "fail") errors.push(`reliability.updateStages.${k}: unknown field ${JSON.stringify(sk)}`);
            if (stage.ok !== undefined && !isCount(stage.ok)) errors.push(`reliability.updateStages.${k}.ok: not a bounded count`);
            if (stage.fail !== undefined && !isCount(stage.fail)) errors.push(`reliability.updateStages.${k}.fail: not a bounded count`);
          }
        }
      }
    }
  }
  // Sweep 131: an empty payload (no rollup, or rollups carrying no
  // counts at all) must not validate — it would count as an
  // install-day in aggregates while reporting nothing. Require at
  // least one non-empty rollup: a positive count, a bucket enum, or
  // a map holding one, anywhere inside usage/reliability.
  const nonEmpty = (v: unknown): boolean =>
    typeof v === "number" ? v > 0
    // Sweep 132: the "0" bucket enums (mcpDistinctToolsBucket,
    // pluginsEnabledBucket) explicitly report zero — no signal.
    : typeof v === "string" ? v.length > 0 && v !== "0"
    : isRecord(v) ? Object.values(v).some(nonEmpty)
    : false;
  if (!nonEmpty(body.usage) && !nonEmpty(body.reliability)) {
    errors.push("payload: no non-empty usage or reliability rollup");
  }
  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, payload: body as unknown as TelemetryPayload };
}

/** Byte length of a raw request body, for hosts that pass text instead of
 *  a Content-Length. UTF-8 bytes, matching the wire limit. */
export function payloadByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

// ---------------------------------------------------------------------------
// Aggregation (aggregate-only storage; raw payloads live <=30 days)
// ---------------------------------------------------------------------------

export interface AggregateCell {
  day: string;
  appVersion: string;
  platform: string;
  arch: string;
  osMajor: number | null;
  /** Number of install-days folded into this cell (one payload = one). */
  installs: number;
  usage: UsageRollup;
  reliability: ReliabilityRollup;
}

function cellKey(p: TelemetryPayload): string {
  return [p.day, p.appVersion, p.platform, p.arch, String(p.osMajor)].join("|");
}

function addMap(into: Record<string, number> | undefined, from: Record<string, number> | undefined): Record<string, number> | undefined {
  if (!from) return into;
  const out: Record<string, number> = { ...(into ?? {}) };
  for (const [k, v] of Object.entries(from)) out[k] = (out[k] ?? 0) + v;
  return out;
}

/** Fold validated payloads into aggregate cells keyed by
 *  day × version × platform × arch × osMajor. Pure: inputs unmutated.
 *  One payload counts as one install-day — there is no identity to
 *  deduplicate by, by design (a NAT-shared lab IP also collapses to one
 *  rate-limit key server-side, but installs are never inferred from IPs). */
export function aggregatePayloads(payloads: readonly TelemetryPayload[]): AggregateCell[] {
  const cells = new Map<string, AggregateCell>();
  for (const p of payloads) {
    const key = cellKey(p);
    let cell = cells.get(key);
    if (!cell) {
      cell = { day: p.day, appVersion: p.appVersion, platform: p.platform, arch: p.arch, osMajor: p.osMajor, installs: 0, usage: {}, reliability: {} };
      cells.set(key, cell);
    }
    cell.installs += 1;
    const u = p.usage, r = p.reliability;
    if (u) {
      cell.usage.analysesRunByType = addMap(cell.usage.analysesRunByType, u.analysesRunByType);
      cell.usage.graphsCreatedByType = addMap(cell.usage.graphsCreatedByType, u.graphsCreatedByType);
      cell.usage.importsByFormat = addMap(cell.usage.importsByFormat, u.importsByFormat);
      cell.usage.exportsByFormat = addMap(cell.usage.exportsByFormat, u.exportsByFormat);
      cell.usage.tableSizeBuckets = addMap(cell.usage.tableSizeBuckets, u.tableSizeBuckets);
      cell.usage.aiChatDaysByProviderClass = addMap(cell.usage.aiChatDaysByProviderClass, u.aiChatDaysByProviderClass);
      if (u.flowJoUsedDays !== undefined) cell.usage.flowJoUsedDays = (cell.usage.flowJoUsedDays ?? 0) + u.flowJoUsedDays;
      // Bucket enums (mcp/plugins) are per-install classifications, not
      // sums: counted in views from payloads, not folded here.
    }
    if (r) {
      for (const f of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
        if (r[f] !== undefined) cell.reliability[f] = (cell.reliability[f] ?? 0) + r[f];
      }
      cell.reliability.errorClasses = addMap(cell.reliability.errorClasses, r.errorClasses);
      cell.reliability.coldStartBucket = addMap(cell.reliability.coldStartBucket, r.coldStartBucket);
      if (r.largeOpenBuckets) {
        const merged: Record<string, Record<string, number>> = { ...(cell.reliability.largeOpenBuckets ?? {}) };
        for (const [rows, inner] of Object.entries(r.largeOpenBuckets)) {
          merged[rows] = addMap(merged[rows], inner) ?? {};
        }
        cell.reliability.largeOpenBuckets = merged;
      }
      if (r.updateStages) {
        const stages: Record<string, { ok: number; fail: number }> = { ...(cell.reliability.updateStages ?? {}) };
        for (const [stage, counts] of Object.entries(r.updateStages)) {
          const cur = stages[stage] ?? { ok: 0, fail: 0 };
          stages[stage] = { ok: cur.ok + (counts.ok ?? 0), fail: cur.fail + (counts.fail ?? 0) };
        }
        cell.reliability.updateStages = stages;
      }
    }
  }
  return [...cells.values()];
}

/** The 30-day raw-retention purge as a pure function: partition stored
 *  raw records into keep/purge by day. A record exactly RAW_RETENTION_DAYS
 *  before `today` is kept; one day older is purged. The host runs this
 *  daily (cron/Worker scheduled handler — see spec doc) and deletes the
 *  purged set; aggregate cells are never purged by it. */
export function purgeRawRecords<T extends { day: string }>(
  records: readonly T[], today: string, retentionDays: number = RAW_RETENTION_DAYS,
): { keep: T[]; purge: T[] } {
  const cutoff = addDays(today, -retentionDays);
  const keep: T[] = [], purge: T[] = [];
  for (const rec of records) (rec.day < cutoff ? purge : keep).push(rec);
  return { keep, purge };
}

/** Small-cell suppression for one numeric value: below the threshold the
 *  cell reads null (suppressed), never the real count. */
export function suppressBelowThreshold(value: number, installs: number, minInstalls: number = SMALL_CELL_MIN_INSTALLS): number | null {
  return installs < minInstalls ? null : value;
}

// ---------------------------------------------------------------------------
// Internal aggregate views (all suppression-aware; pure over cells)
// ---------------------------------------------------------------------------

export interface VersionAdoptionRow { appVersion: string; platform: string; installs: number | null }

export function versionAdoptionView(cells: readonly AggregateCell[]): VersionAdoptionRow[] {
  const byKey = new Map<string, { appVersion: string; platform: string; installs: number }>();
  for (const c of cells) {
    const k = `${c.appVersion}|${c.platform}`;
    const cur = byKey.get(k) ?? { appVersion: c.appVersion, platform: c.platform, installs: 0 };
    cur.installs += c.installs;
    byKey.set(k, cur);
  }
  return [...byKey.values()]
    .map((r) => ({ appVersion: r.appVersion, platform: r.platform, installs: suppressBelowThreshold(r.installs, r.installs) }))
    .sort((a, b) => a.appVersion.localeCompare(b.appVersion) || a.platform.localeCompare(b.platform));
}

export interface RankedCount { key: string; count: number | null }

/** Feature counts ranked high→low across all cells, each suppressed when
 *  the backing installs <10. Ties break by key for a stable view. */
export function rankedCountsView(
  cells: readonly AggregateCell[],
  pick: (c: AggregateCell) => Record<string, number> | undefined,
): RankedCount[] {
  const totals = new Map<string, number>();
  // Sweep 131: suppression backing is per key — only installs in cells
  // that actually reported the key back it. A rare key reported by 2
  // installs was unsuppressed whenever unrelated cells pushed the
  // global install count past the threshold.
  const backing = new Map<string, number>();
  for (const c of cells) {
    for (const [k, v] of Object.entries(pick(c) ?? {})) {
      totals.set(k, (totals.get(k) ?? 0) + v);
      if (v > 0) backing.set(k, (backing.get(k) ?? 0) + c.installs);
    }
  }
  return [...totals.entries()]
    .map(([key, count]) => ({ key, count: suppressBelowThreshold(count, backing.get(key) ?? 0) }))
    .sort((a, b) => (b.count ?? -1) - (a.count ?? -1) || a.key.localeCompare(b.key));
}

/** Crash-free ratio over sessions with a known exit: cleanExits /
 *  (cleanExits + crashes). Null when no installs back the cell or no
 *  session recorded an exit (never a fake 0% or 100%). */
export function crashFreeRatioView(cells: readonly AggregateCell[]): number | null {
  let installs = 0, clean = 0, crashes = 0;
  for (const c of cells) {
    installs += c.installs;
    clean += c.reliability.cleanExits ?? 0;
    crashes += c.reliability.crashes ?? 0;
  }
  if (installs < SMALL_CELL_MIN_INSTALLS || clean + crashes === 0) return null;
  return clean / (clean + crashes);
}

export interface UpdateFunnelStage { stage: string; ok: number | null; fail: number | null; okRate: number | null }

/** Update funnel by stage: counts suppressed below 10 installs; okRate is
 *  null when a stage saw no attempts (never NaN). */
export function updateFunnelView(cells: readonly AggregateCell[]): UpdateFunnelStage[] {
  let installs = 0;
  const stages = new Map<string, { ok: number; fail: number }>();
  for (const c of cells) {
    installs += c.installs;
    for (const [stage, counts] of Object.entries(c.reliability.updateStages ?? {})) {
      const cur = stages.get(stage) ?? { ok: 0, fail: 0 };
      cur.ok += counts.ok; cur.fail += counts.fail;
      stages.set(stage, cur);
    }
  }
  return [...stages.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([stage, v]) => {
      const ok = suppressBelowThreshold(v.ok, installs);
      const fail = suppressBelowThreshold(v.fail, installs);
      const total = v.ok + v.fail;
      return { stage, ok, fail, okRate: installs < SMALL_CELL_MIN_INSTALLS || total === 0 ? null : v.ok / total };
    });
}

// ---------------------------------------------------------------------------
// Rate limiting + the ingest handler (reference)
//
// Honest tension, stated plainly: rate limiting needs SOME transient key
// per sender, and the only one available without identity is the source
// IP. The IP is used ONLY as an in-memory token-bucket key: it is never
// stored with a payload, never logged, never written to disk, and the
// bucket map is size-capped with eviction. A lab behind NAT shares one
// bucket (they also share one legitimate daily send each, so the burst
// below is sized for that). If that trade is unacceptable, the alternative
// is no rate limiting at all — the size cap and allowlist still bound
// abuse, at higher compute cost. The spec doc records the decision.
// (See TELEMETRY-INGEST.md.)
// ---------------------------------------------------------------------------

export interface RateLimiterOptions {
  /** Burst allowance per key. Legitimate clients send ≤1 payload/day;
   *  3 absorbs retries and clock skew without opening a flood gate. */
  capacity?: number;
  /** Milliseconds to refill one token. Default 8h → sustained ≈3/day. */
  refillMs?: number;
  /** Hard cap on tracked keys; oldest-touched evicted beyond it, so the
   *  map itself cannot be memory-exhausted by spoofed sources. */
  maxKeys?: number;
}

export class RateLimiter {
  private readonly capacity: number;
  private readonly refillMs: number;
  private readonly maxKeys: number;
  private readonly buckets = new Map<string, { tokens: number; updatedMs: number }>();

  constructor(opts: RateLimiterOptions = {}) {
    this.capacity = opts.capacity ?? 3;
    this.refillMs = opts.refillMs ?? 8 * 60 * 60 * 1000;
    this.maxKeys = opts.maxKeys ?? 10_000;
  }

  /** Consume one token for `key` at `nowMs`. Returns false when limited.
   *  The key lives only in this in-memory map — see the tension note. */
  allow(key: string, nowMs: number): boolean {
    let b = this.buckets.get(key);
    if (!b) {
      if (this.buckets.size >= this.maxKeys) {
        const oldest = this.buckets.keys().next().value;
        if (oldest !== undefined) this.buckets.delete(oldest);
      }
      b = { tokens: this.capacity, updatedMs: nowMs };
      this.buckets.set(key, b);
    }
    const elapsed = Math.max(0, nowMs - b.updatedMs);
    b.tokens = Math.min(this.capacity, b.tokens + elapsed / this.refillMs);
    b.updatedMs = nowMs;
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    // Re-insert to keep eviction order = least-recently-touched.
    this.buckets.delete(key);
    this.buckets.set(key, b);
    return true;
  }

  /** Number of keys currently tracked (tests/diagnostics; never payloads). */
  trackedKeys(): number {
    return this.buckets.size;
  }
}

export interface IngestRequest {
  /** Raw request text (already read by the host; its Content-Length is
   *  the size signal — this module never touches headers). */
  bodyText: string;
  /** Transient rate-limit key supplied by the host (e.g. source IP).
   *  Used for the bucket check only; never stored with the payload. */
  rateKey: string;
  nowMs: number;
}

export interface IngestResponse {
  status: number;
  /** Short machine-readable outcome; safe to log (no payload content). */
  code: "accepted" | "rate-limited" | "invalid-json" | "too-large" | "invalid-payload";
  payload?: TelemetryPayload;
}

/** The reference ingest step: rate-limit → size → parse → validate.
 *  Order matters: the size cap is checked on bytes BEFORE JSON.parse so
 *  an oversized body costs no parse; the rate check is first so floods
 *  cost almost nothing. The host persists `payload` only on accepted,
 *  and must NOT persist rateKey alongside it. */
export function handleIngest(req: IngestRequest, limiter: RateLimiter): IngestResponse {
  if (!limiter.allow(req.rateKey, req.nowMs)) return { status: 429, code: "rate-limited" };
  const bytes = payloadByteLength(req.bodyText);
  if (bytes > MAX_PAYLOAD_BYTES) return { status: 413, code: "too-large" };
  // Duplicate keys: JSON.parse silently keeps the last value, which
  // would let a smuggled first value (e.g. a second schema version or
  // day) pass unseen. The audit spec requires rejecting them over the
  // raw text before parsing (findDuplicateJsonKeys, telemetry-audit).
  if (findDuplicateJsonKeys(req.bodyText).length > 0) return { status: 400, code: "invalid-json" };
  let decoded: unknown;
  try {
    decoded = JSON.parse(req.bodyText);
  } catch {
    return { status: 400, code: "invalid-json" };
  }
  const result = validateTelemetryPayload(decoded, bytes);
  if (!result.ok) return { status: 400, code: "invalid-payload" };
  return { status: 202, code: "accepted", payload: result.payload };
}
