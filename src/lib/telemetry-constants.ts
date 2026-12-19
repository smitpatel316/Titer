// Single source for the telemetry wire contract constants (Plane
// seq 927). Sweep-131 RCA class C: bucket boundaries and schema
// constants were duplicated per module (schema / usage / reliability /
// ingest / audit) and pinned to each module's own reading, so they
// drifted (the 500k boundary differed across modules). Every module
// now imports from here; tests/plane33/seq927-telemetry-constants.ts
// pins cross-module equality and that no module re-declares a literal
// bucket list.
//
// This module is pure and import-free on purpose: the ingest
// reference validator (the server shape) must not import app types,
// and a constants-only module is safe for both sides to share.

export const TELEMETRY_SCHEMA_VERSION = 1 as const;

/** Hard cap on any single daily count on the wire. */
export const TELEMETRY_MAX_COUNT = 1_000_000;

/** Small-cell suppression threshold: no aggregate cell backed by
 *  fewer than this many installs is published or shown. */
export const TELEMETRY_MIN_CELL_SIZE = 10;

/** Largest flowJoUsedDays the wire accepts (distinct days in a daily
 *  window cannot exceed one month's worth). */
export const TELEMETRY_MAX_FLOWJO_DAYS = 31;

/** Largest osMajor the wire accepts (a major-version number, never a
 *  build). Schema, ingest, and audit must agree exactly: a client-valid
 *  payload above the ingest bound wedges the on-device queue. */
export const TELEMETRY_MAX_OS_MAJOR = 40;

export const TELEMETRY_PLATFORMS = ["macos", "windows", "linux"] as const;
export const TELEMETRY_ARCHES = ["arm64", "x64", "other"] as const;
export const TELEMETRY_FILE_FORMATS = ["csv", "xlsx", "pzfx", "prism", "hlx", "pzf", "other"] as const;
export const TELEMETRY_PROVIDER_CLASSES = ["anthropic", "openai", "google", "ollama", "other"] as const;
export const TELEMETRY_ERROR_CLASSES = [
  "uncaught-exception",
  "unhandled-rejection",
  "rust-panic",
  "other",
] as const;
export const TELEMETRY_UPDATE_STAGES = ["check", "download", "install", "relaunch"] as const;

export const TABLE_SIZE_BUCKETS = ["lt100", "b100_1k", "b1k_10k", "b10k_100k", "b100k_500k", "gt500k"] as const;
export type TableSizeBucket = (typeof TABLE_SIZE_BUCKETS)[number];

/** Lower bounds (inclusive) of each table-size bucket after the
 *  first: 100 starts b100_1k, …, 500000 starts gt500k. */
export const TABLE_SIZE_BUCKET_BOUNDS = [100, 1_000, 10_000, 100_000, 500_000] as const;

export const MCP_TOOL_BUCKETS = ["0", "1-5", "6-20", "21+"] as const;
export type McpToolBucket = (typeof MCP_TOOL_BUCKETS)[number];

export const PLUGIN_BUCKETS = ["0", "1", "2-5", "6+"] as const;
export type PluginBucket = (typeof PLUGIN_BUCKETS)[number];

export const TIME_BUCKETS = ["lt1s", "1_2s", "2_5s", "5_10s", "gt10s"] as const;
export type TimeBucket = (typeof TIME_BUCKETS)[number];

/** Lower bounds (inclusive, ms) of each time bucket after the first. */
export const TIME_BUCKET_BOUNDS_MS = [1_000, 2_000, 5_000, 10_000] as const;

/** The table-size bucket for a row count. Invalid input (NaN,
 *  negative, non-finite) reads as the smallest bucket. */
export function tableSizeBucketForRows(rows: number): TableSizeBucket {
  if (!Number.isFinite(rows)) return TABLE_SIZE_BUCKETS[0];
  for (let i = 0; i < TABLE_SIZE_BUCKET_BOUNDS.length; i++) {
    if (rows < TABLE_SIZE_BUCKET_BOUNDS[i]) return TABLE_SIZE_BUCKETS[i];
  }
  return TABLE_SIZE_BUCKETS[TABLE_SIZE_BUCKETS.length - 1];
}

/** The duration bucket for a millisecond span. */
export function timeBucketForMs(ms: number): TimeBucket {
  if (!Number.isFinite(ms)) return TIME_BUCKETS[0];
  for (let i = 0; i < TIME_BUCKET_BOUNDS_MS.length; i++) {
    if (ms < TIME_BUCKET_BOUNDS_MS[i]) return TIME_BUCKETS[i];
  }
  return TIME_BUCKETS[TIME_BUCKETS.length - 1];
}

/** The distinct-MCP-tools bucket for a count of distinct tools used. */
export function mcpToolBucketFor(count: number): McpToolBucket {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count <= 5) return "1-5";
  if (count <= 20) return "6-20";
  return "21+";
}

/** The enabled-plugins bucket for a count of enabled plugins. */
export function pluginBucketFor(count: number): PluginBucket {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count === 1) return "1";
  if (count <= 5) return "2-5";
  return "6+";
}
