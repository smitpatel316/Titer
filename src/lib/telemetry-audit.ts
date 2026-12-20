// Plane 10 Lane F — adversarial privacy audit reference amendments.
//
// Lanes A–E had not pushed plane10/* branches when this audit ran (checked
// at start and close), so this module is the contract amendment the shared
// schema v1 must be pinned against, plus the fixes that were implementable
// in-lane. Lane A owns src/lib/telemetry-schema.ts; this file does not
// replace it — it defines the validation/coarsening/consent semantics A–E
// must call or match exactly. See docs/telemetry-privacy-audit.md for the
// full attack table. Everything here is pure and never touches storage,
// network, or the DOM: callers fail-silent around it (telemetry must never
// throw to the app), and `assertAllowlistedTelemetry` throwing is internal
// to the builder only.

/** Hard cap on any single daily count. Exact large counts are both
 *  fingerprinting surface and meaningless beyond this granularity. */
export const COARSE_MAX_COUNT = 50;

/** Refuse counts above this at validation (a builder bug or a smuggled
 *  payload, never a real day). */
import {
  MCP_TOOL_BUCKETS,
  PLUGIN_BUCKETS,
  TABLE_SIZE_BUCKETS,
  TELEMETRY_ARCHES,
  TELEMETRY_FILE_FORMATS,
  TELEMETRY_MAX_COUNT,
  TELEMETRY_MAX_FLOWJO_DAYS,
  TELEMETRY_MAX_OS_MAJOR,
  TELEMETRY_MIN_CELL_SIZE,
  TELEMETRY_PLATFORMS,
  TELEMETRY_PROVIDER_CLASSES,
  TELEMETRY_SCHEMA_VERSION,
  TELEMETRY_UPDATE_STAGES,
  TIME_BUCKETS as TELEMETRY_TIME_BUCKETS,
} from "./telemetry-constants";

export const MAX_TELEMETRY_COUNT = TELEMETRY_MAX_COUNT;

/** Publish suppression threshold: no aggregate cell under this many
 *  installs is shown or published (shared privacy contract). */
export const SMALL_CELL_K = TELEMETRY_MIN_CELL_SIZE;

export type TelemetryPlatform = (typeof TELEMETRY_PLATFORMS)[number];
export type TelemetryArch = (typeof TELEMETRY_ARCHES)[number];

export interface UsageRollupV1 {
  analysesRunByType: Record<string, number>;
  graphsCreatedByType: Record<string, number>;
  importsByFormat: Record<string, number>;
  exportsByFormat: Record<string, number>;
  tableSizeBuckets: Record<string, number>;
  aiChatDaysByProviderClass: Record<string, number>;
  mcpDistinctToolsBucket: string;
  pluginsEnabledBucket: string;
  flowJoUsedDays: number;
}

export interface ReliabilityRollupV1 {
  sessionsStarted: number;
  cleanExits: number;
  crashes: number;
  errorClasses: Record<string, number>;
  coldStartBucket: Record<string, number>;
  largeOpenBuckets: Record<string, number>;
  updateStages: Record<string, { ok: number; fail: number }>;
  refusedLaunches: number;
}

export interface TelemetryPayloadV1 {
  v: typeof TELEMETRY_SCHEMA_VERSION;
  day: string;
  platform: TelemetryPlatform;
  arch: TelemetryArch;
  appVersion: string;
  osMajor: number | null;
  usage?: UsageRollupV1;
  reliability?: ReliabilityRollupV1;
}

/** The closed key sets a count map may use. Lane A supplies the real
 *  62-type AnalysisType / 66-type GraphType unions; the audit pins pass
 *  synthetic sets. Membership is exact string equality, so homoglyph
 *  keys (Cyrillic а, full-width letters) never match. */
export interface TelemetryKeySets {
  analysisTypes: ReadonlySet<string>;
  graphTypes: ReadonlySet<string>;
  /** Closed scrubbed-class taxonomy ONLY (Lane C). Never free error text,
   *  never `err.name`, never the error-log `action` (the project title). */
  errorClasses: ReadonlySet<string>;
}

const PLATFORMS = new Set<string>(TELEMETRY_PLATFORMS);
const ARCHES = new Set<string>(TELEMETRY_ARCHES);
const FORMAT_KEYS = new Set<string>(TELEMETRY_FILE_FORMATS);
const SIZE_BUCKETS = new Set<string>(TABLE_SIZE_BUCKETS);
const PROVIDER_CLASSES = new Set<string>(TELEMETRY_PROVIDER_CLASSES);
const MCP_TOOL_BUCKET_SET = new Set<string>(MCP_TOOL_BUCKETS);
const PLUGIN_BUCKET_SET = new Set<string>(PLUGIN_BUCKETS);
const COLD_START_BUCKETS = new Set<string>(TELEMETRY_TIME_BUCKETS);
const UPDATE_STAGES = new Set<string>(TELEMETRY_UPDATE_STAGES);
const TIME_BUCKETS = new Set<string>(TELEMETRY_TIME_BUCKETS);

const TOP_KEYS = new Set(["v", "day", "platform", "arch", "appVersion", "osMajor", "usage", "reliability"]);
const USAGE_KEYS = new Set([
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
const RELIABILITY_KEYS = new Set([
  "sessionsStarted",
  "cleanExits",
  "crashes",
  "errorClasses",
  "coldStartBucket",
  "largeOpenBuckets",
  "updateStages",
  "refusedLaunches",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertExactKeys(obj: Record<string, unknown>, allowed: ReadonlySet<string>, where: string): void {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) throw new Error(`telemetry: unknown key ${JSON.stringify(key)} in ${where}`);
  }
}

function assertCount(value: unknown, where: string): void {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > MAX_TELEMETRY_COUNT
  ) {
    throw new Error(`telemetry: bad count in ${where}`);
  }
}

function assertCountMap(
  value: unknown,
  allowedKeys: ReadonlySet<string>,
  where: string,
): void {
  if (!isRecord(value)) throw new Error(`telemetry: ${where} must be an object`);
  for (const [key, count] of Object.entries(value)) {
    if (!allowedKeys.has(key)) throw new Error(`telemetry: unknown key ${JSON.stringify(key)} in ${where}`);
    assertCount(count, `${where}.${key}`);
  }
}

/** Strict YYYY-MM-DD with a real calendar date. A datetime suffix, a
 *  free-form string, or an impossible date (2026-02-30) is refused —
 *  `day` is the linkage key against the update ping, so its exact shape
 *  is part of the privacy contract. */
export function isValidTelemetryDay(day: unknown): day is string {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const month = Number(day.slice(5, 7));
  const date = Number(day.slice(8, 10));
  if (month < 1 || month > 12 || date < 1 || date > 31) return false;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === day;
}

/** Coarsen any version-ish string to the release core `x.y.z`, or null
 *  when it is not version-shaped. Prerelease/build metadata is dropped
 *  (it can only add fingerprinting surface); anything carrying path
 *  separators, query chars, spaces, or a leading `v` trick beyond the
 *  optional prefix is refused. Lane A must send only this form. */
export function coarsenAppVersion(version: unknown): string | null {
  if (typeof version !== "string") return null;
  // Whole-string shape first: optional `v`, x.y.z core, optional
  // `-prerelease`/`+build` of semver identifier chars only. A smuggled
  // `&x=../` suffix fails the whole string, never coarsens into
  // acceptance — refuse-loud inputs stay refused so builder bugs
  // surface in tests.
  if (!/^v?\d+\.\d+\.\d+(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/i.test(version)) {
    return null;
  }
  return version.replace(/^v/i, "").split(/[-+]/)[0] ?? null;
}

/** Throw on any unknown key, non-enum value, or malformed count anywhere
 *  in a v1 payload. Internal to the builder (spec: assertAllowlisted
 *  throws; the builder catches and sends nothing). */
export function assertAllowlistedTelemetry(payload: unknown, ctx: TelemetryKeySets): asserts payload is TelemetryPayloadV1 {
  if (!isRecord(payload)) throw new Error("telemetry: payload must be an object");
  assertExactKeys(payload, TOP_KEYS, "payload");
  if (payload.v !== TELEMETRY_SCHEMA_VERSION) throw new Error(`telemetry: v must be ${TELEMETRY_SCHEMA_VERSION}`);
  if (!isValidTelemetryDay(payload.day)) throw new Error("telemetry: bad day");
  if (typeof payload.platform !== "string" || !PLATFORMS.has(payload.platform)) {
    throw new Error("telemetry: bad platform");
  }
  if (typeof payload.arch !== "string" || !ARCHES.has(payload.arch)) {
    throw new Error("telemetry: bad arch");
  }
  if (coarsenAppVersion(payload.appVersion) === null || payload.appVersion !== coarsenAppVersion(payload.appVersion)) {
    throw new Error("telemetry: appVersion must be a plain x.y.z core");
  }
  const osMajor = payload.osMajor;
  if (osMajor !== null && !(typeof osMajor === "number" && Number.isSafeInteger(osMajor) && osMajor >= 0 && osMajor <= TELEMETRY_MAX_OS_MAJOR)) {
    throw new Error("telemetry: bad osMajor");
  }
  if (payload.usage !== undefined) assertUsage(payload.usage, ctx);
  if (payload.reliability !== undefined) assertReliability(payload.reliability, ctx);
  if (payload.usage === undefined && payload.reliability === undefined) {
    throw new Error("telemetry: a payload with neither rollup carries no signal and must not be built");
  }
}

function assertUsage(value: unknown, ctx: TelemetryKeySets): void {
  if (!isRecord(value)) throw new Error("telemetry: usage must be an object");
  assertExactKeys(value, USAGE_KEYS, "usage");
  // Sparse wire shape (telemetry-schema.ts sanitizers): empty maps and
  // unset buckets are omitted, never sent as empty/zero — an absent field
  // asserts nothing; a present one (null included) must still validate.
  if (value.analysesRunByType !== undefined) assertCountMap(value.analysesRunByType, ctx.analysisTypes, "usage.analysesRunByType");
  if (value.graphsCreatedByType !== undefined) assertCountMap(value.graphsCreatedByType, ctx.graphTypes, "usage.graphsCreatedByType");
  if (value.importsByFormat !== undefined) assertCountMap(value.importsByFormat, FORMAT_KEYS, "usage.importsByFormat");
  if (value.exportsByFormat !== undefined) assertCountMap(value.exportsByFormat, FORMAT_KEYS, "usage.exportsByFormat");
  if (value.tableSizeBuckets !== undefined) assertCountMap(value.tableSizeBuckets, SIZE_BUCKETS, "usage.tableSizeBuckets");
  if (value.aiChatDaysByProviderClass !== undefined) assertCountMap(value.aiChatDaysByProviderClass, PROVIDER_CLASSES, "usage.aiChatDaysByProviderClass");
  if (value.mcpDistinctToolsBucket !== undefined && (typeof value.mcpDistinctToolsBucket !== "string" || !MCP_TOOL_BUCKET_SET.has(value.mcpDistinctToolsBucket))) {
    throw new Error("telemetry: bad mcpDistinctToolsBucket");
  }
  if (value.pluginsEnabledBucket !== undefined && (typeof value.pluginsEnabledBucket !== "string" || !PLUGIN_BUCKET_SET.has(value.pluginsEnabledBucket))) {
    throw new Error("telemetry: bad pluginsEnabledBucket");
  }
  if (value.flowJoUsedDays !== undefined) {
    assertCount(value.flowJoUsedDays, "usage.flowJoUsedDays");
    if ((value.flowJoUsedDays as number) > TELEMETRY_MAX_FLOWJO_DAYS) {
      throw new Error("telemetry: bad count in usage.flowJoUsedDays");
    }
  }
}

function assertReliability(value: unknown, ctx: TelemetryKeySets): void {
  if (!isRecord(value)) throw new Error("telemetry: reliability must be an object");
  assertExactKeys(value, RELIABILITY_KEYS, "reliability");
  // Sparse wire shape, as in assertUsage: a zero scalar (crashes on a
  // good day) or an empty map is omitted by the builder, not sent.
  for (const scalar of ["sessionsStarted", "cleanExits", "crashes", "refusedLaunches"] as const) {
    if (value[scalar] !== undefined) assertCount(value[scalar], `reliability.${scalar}`);
  }
  if (value.errorClasses !== undefined) assertCountMap(value.errorClasses, ctx.errorClasses, "reliability.errorClasses");
  if (value.coldStartBucket !== undefined) assertCountMap(value.coldStartBucket, COLD_START_BUCKETS, "reliability.coldStartBucket");
  if (value.largeOpenBuckets !== undefined) {
    if (!isRecord(value.largeOpenBuckets)) throw new Error("telemetry: largeOpenBuckets must be an object");
    for (const [key, count] of Object.entries(value.largeOpenBuckets)) {
      if (isRecord(count)) {
        // Nested wire shape: { "<rows bucket>": { "<time bucket>": count } }.
        if (!SIZE_BUCKETS.has(key)) {
          throw new Error(`telemetry: unknown largeOpenBuckets key ${JSON.stringify(key)}`);
        }
        for (const [time, inner] of Object.entries(count)) {
          if (!TIME_BUCKETS.has(time)) {
            throw new Error(`telemetry: unknown largeOpenBuckets key ${JSON.stringify(key)}`);
          }
          assertCount(inner, `reliability.largeOpenBuckets.${key}.${time}`);
        }
        continue;
      }
      const parts = key.split(":");
      const [rows, time] = parts;
      // Sweep 131: exactly "rows:time" — an extra segment ("a:b:c")
      // used to pass on its first two parts.
      if (parts.length !== 2 || !SIZE_BUCKETS.has(rows ?? "") || !TIME_BUCKETS.has(time ?? "")) {
        throw new Error(`telemetry: unknown largeOpenBuckets key ${JSON.stringify(key)}`);
      }
      assertCount(count, `reliability.largeOpenBuckets.${key}`);
    }
  }
  if (value.updateStages === undefined) return;
  if (!isRecord(value.updateStages)) throw new Error("telemetry: updateStages must be an object");
  assertExactKeys(value.updateStages, UPDATE_STAGES, "reliability.updateStages");
  for (const [stage, counts] of Object.entries(value.updateStages)) {
    if (!isRecord(counts)) throw new Error(`telemetry: updateStages.${stage} must be an object`);
    assertExactKeys(counts, new Set(["ok", "fail"]), `reliability.updateStages.${stage}`);
    assertCount(counts.ok, `reliability.updateStages.${stage}.ok`);
    assertCount(counts.fail, `reliability.updateStages.${stage}.fail`);
  }
}

/** Coarsen a per-type count map against fingerprinting (attack 2): keys
 *  outside the allowlist and zero counts drop, counts under `minCount`
 *  fold into `other`, survivors cap at COARSE_MAX_COUNT, and at most
 *  `topK` keys survive (the rest fold too). `other` is omitted when
 *  nothing folded. Unknown keys never reach `other` — they drop, so a
 *  poisoned key cannot launder a count into the payload. */
export function coarsenCountMap(
  map: Readonly<Record<string, number>>,
  allowedKeys: ReadonlySet<string>,
  opts: { topK?: number; minCount?: number } = {},
): Record<string, number> {
  const topK = opts.topK ?? 10;
  const minCount = opts.minCount ?? 3;
  const kept: Array<[string, number]> = [];
  let other = 0;
  for (const [key, count] of Object.entries(map)) {
    if (!allowedKeys.has(key)) continue;
    if (!Number.isSafeInteger(count) || count <= 0) continue;
    if (count < minCount) {
      other += count;
    } else {
      kept.push([key, Math.min(count, COARSE_MAX_COUNT)]);
    }
  }
  kept.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  for (const [, count] of kept.slice(topK)) other += count;
  const out: Record<string, number> = {};
  for (const [key, count] of kept.slice(0, topK)) out[key] = count;
  if (other > 0) out.other = Math.min(other, COARSE_MAX_COUNT);
  return out;
}

/** Stable string key for a count vector, for fingerprint-entropy
 *  measurement in tests and for server-side cell keys. */
export function countVectorKey(map: Readonly<Record<string, number>>): string {
  return Object.entries(map)
    .filter(([, v]) => v !== 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${k}:${v}`)
    .join(",");
}

/** Publish-time small-cell suppression: keep only cells backed by at
 *  least `k` installs. Necessary but NOT sufficient alone — see the
 *  audit doc on raw-per-day storage and day-differential attacks. */
export function suppressSmallCells<T extends { installs: number }>(cells: readonly T[], k: number = SMALL_CELL_K): T[] {
  return cells.filter((c) => c.installs >= k);
}

/** Consent read semantics (attack 5): telemetry categories are ON only
 *  when the stored value is the literal "1". This deliberately mirrors
 *  `loadExtendedLog` (`=== "1"`, default OFF) and NOT `loadAutoUpdateCheck`
 *  (`!== "0"`, default ON) — copying the update-check pattern for a new
 *  telemetry category would silently opt every install in. Missing,
 *  garbage, and "true"/"yes" all read OFF. */
export function telemetryConsentOn(stored: string | null | undefined): boolean {
  return stored === "1";
}

/** Send-time jitter (attack 3): bucket a uniform [0,1) draw into whole
 * minutes over a sub-2-hour window, so the telemetry POST never leaves
 * at launch instant next to the update ping. The caller supplies the
 * randomness (Math.random in production); out-of-range draws clamp. */
export function sendDelayMs(rand01: number): number {
  const r = Number.isFinite(rand01) ? Math.min(Math.max(rand01, 0), 0.999999) : 0;
  return Math.floor(r * 119) * 60_000;
}

/** Find duplicate object keys in raw JSON text. `JSON.parse` silently
 *  keeps the last duplicate, so a smuggled `{"v":1,"v":2}` is invisible
 *  after parsing — the server (Lane E) must run this over the raw body
 *  before parsing, exactly as its feedback endpoint rejects unknown
 *  fields (feedback-server `deny_unknown_fields`). String contents are
 *  respected (escapes honoured), so key-looking text inside a value
 *  never counts. Returns each duplicated key once, in first-repeat
 *  order. Best-effort on malformed JSON: an unterminated string just
 *  ends the scan (the parse that follows will reject the body). */
export function findDuplicateJsonKeys(text: string): string[] {
  const duplicates: string[] = [];
  const stack: Array<Set<string>> = [];
  let i = 0;
  const readString = (): string => {
    // text[i] is the opening quote.
    let out = "";
    i++;
    while (i < text.length) {
      const c = text[i]!;
      if (c === "\\") {
        const next = text[i + 1];
        if (next === "u") {
          out += String.fromCharCode(Number.parseInt(text.slice(i + 2, i + 6), 16) || 0);
          i += 6;
        } else {
          out += next ?? "";
          i += 2;
        }
        continue;
      }
      if (c === '"') {
        i++;
        return out;
      }
      out += c;
      i++;
    }
    return out;
  };
  while (i < text.length) {
    const c = text[i]!;
    if (c === '"') {
      const value = readString();
      // A string is a key when the next non-space char is ':' and we are
      // inside an object.
      let j = i;
      while (j < text.length && /\s/.test(text[j]!)) j++;
      if (text[j] === ":" && stack.length > 0) {
        const scope = stack[stack.length - 1]!;
        if (scope.has(value) && !duplicates.includes(value)) duplicates.push(value);
        scope.add(value);
      }
      continue;
    }
    if (c === "{") stack.push(new Set());
    else if (c === "}") stack.pop();
    i++;
  }
  return duplicates;
}
