// Privacy-safe reliability telemetry (Round 10, Lane C) — opt-in,
// default OFF, counts and coarse buckets only.
//
// This module implements the `reliability` category of the shared
// telemetry schema v1 (see HANDOFF: payload {v, day, platform, arch,
// appVersion, osMajor, reliability?: ReliabilityRollup}). Lane A owns
// the canonical payload builder (`src/lib/telemetry-schema.ts`, not yet
// on main at this lane's base); until it lands, this module is
// self-contained to the same field-for-field contract so the rollups
// compose unchanged: `getReliabilityRollup(day?)` returns exactly the
// `ReliabilityRollup` the shared builder embeds. This module invents
// no endpoint and sends nothing — storage is a local rollup queue
// under one key (Lane D reads it; Lane A may adopt these keys).
//
// Privacy contract (non-negotiable):
// - Anonymous: no session/user/device/install IDs anywhere. A session
//   is only a day string (`YYYY-MM-DD`, local): `pendingDay` remembers
//   "a session started that day and has not exited cleanly yet". A
//   crash is inferred at the NEXT launch (pending marker still set),
//   never tracked per session.
// - Allowlist only: every persisted/sent field is enumerated below.
//   Loaded state is re-sanitized field by field, so a hand-edited or
//   corrupted store cannot inject keys into a payload. Error inputs
//   contribute ONLY a taxonomy class (see classifyErrorClass) — never
//   the message, stack, error name, action/title, or any path.
// - Consent: `telemetryReliability` defaults OFF (nothing is stored,
//   not even markers). Turning it off discards all queued rollups
//   immediately via saveTelemetryReliabilityConsent(false).
// - Fail-silent: every exported function swallows every error
//   (throwing/full/absent storage included) and never throws to its
//   caller. Telemetry must never crash or block the app.

/** Coarse duration buckets, shared by cold-start and large-open times.
 *  Boundaries: `<1000ms`, `1000–1999`, `2000–4999`, `5000–9999`,
 *  `>=10000` (lower bound inclusive). */
export type DurationBucket = "lt1s" | "1_2s" | "2_5s" | "5_10s" | "gt10s";

/** Coarse table-size buckets, aligned with the usage category's
 *  `tableSizeBuckets` keys so the two categories agree on what "large"
 *  means. Boundaries: `<100`, `100–999`, `1000–9999`, `10000–99999`,
 *  `100000–499999`, `>=500000` rows (lower bound inclusive). */
export type RowsBucket = "lt100" | "b100_1k" | "b1k_10k" | "b10k_100k" | "b100k_500k" | "gt500k";

/** Error classes from the EXISTING error-log taxonomy only
 *  (`src/lib/error-log.ts` ErrorKinds plus the shell's rust-panic kind,
 *  `src-tauri/src/mcp/settings.rs`). The free-form error name/message
 *  is deliberately dropped: it is caller-controlled text. */
export type ErrorClass = "uncaught-exception" | "unhandled-rejection" | "rust-panic" | "other";

export type UpdateStage = "check" | "download" | "install" | "relaunch";
export type UpdateOutcome = "ok" | "fail";

/** The reliability rollup for one day — exactly the shared schema v1
 *  `reliability` object. Counts only; no field can carry text. */
export interface ReliabilityRollup {
  sessionsStarted: number;
  cleanExits: number;
  /** Sessions that started (attributed to their start day) and never
   *  marked a clean exit before the next launch took the marker. */
  crashes: number;
  errorClasses: Partial<Record<ErrorClass, number>>;
  coldStartBucket: Partial<Record<DurationBucket, number>>;
  /** Project-open duration by project size: rows bucket → duration
   *  bucket → count. Only completed opens are recorded. */
  largeOpenBuckets: Partial<Record<RowsBucket, Partial<Record<DurationBucket, number>>>>;
  updateStages: Record<UpdateStage, { ok: number; fail: number }>;
  /** GUI launches the shell refused before any window existed
   *  (session gate, seq 788 investigation — see PR body). No frontend
   *  path can observe those today; the counter exists for the native
   *  bridge Lane A/D may add. */
  refusedLaunches: number;
}

/** The consent key: `"1"` = on; absent/anything else = off. */
export const TELEMETRY_RELIABILITY_CONSENT_KEY = "titer.telemetry-reliability";
/** The local rollup queue: `{ v, pendingDay, days }` as JSON. */
export const TELEMETRY_RELIABILITY_KEY = "titer.telemetry-reliability-v1";
export const TELEMETRY_RELIABILITY_CHANGED_EVENT = "titer:telemetry-reliability-changed";

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** Local rollups older than this are pruned on save: the daily payload
 *  is built from recent days only, and stale days would only linger. */
const MAX_AGE_DAYS = 62;
const MAX_COUNT = 1_000_000_000;

// ── Pure bucket/classify helpers (pinned directly) ─────────────────────

export function durationBucketOf(ms: number): DurationBucket {
  if (!Number.isFinite(ms) || ms < 1000) return "lt1s";
  if (ms < 2000) return "1_2s";
  if (ms < 5000) return "2_5s";
  if (ms < 10000) return "5_10s";
  return "gt10s";
}

export function rowsBucketOf(rows: number): RowsBucket {
  if (!Number.isFinite(rows) || rows < 100) return "lt100";
  if (rows < 1000) return "b100_1k";
  if (rows < 10000) return "b1k_10k";
  if (rows < 100000) return "b10k_100k";
  if (rows < 500000) return "b100k_500k";
  return "gt500k";
}

const ERROR_CLASSES: readonly ErrorClass[] = ["uncaught-exception", "unhandled-rejection", "rust-panic", "other"];
const DURATION_BUCKETS: readonly DurationBucket[] = ["lt1s", "1_2s", "2_5s", "5_10s", "gt10s"];
const ROWS_BUCKETS: readonly RowsBucket[] = ["lt100", "b100_1k", "b1k_10k", "b10k_100k", "b100k_500k", "gt500k"];
const UPDATE_STAGES: readonly UpdateStage[] = ["check", "download", "install", "relaunch"];

/** Map an error-log (kind, error_type) pair to a taxonomy class.
 *  Anything unrecognized — including crafted error names carrying
 *  paths or project names — collapses to `"other"`. The raw inputs
 *  never appear in the output. */
export function classifyErrorClass(kind: unknown, errorType?: unknown): ErrorClass {
  const k = typeof kind === "string" ? kind : "";
  if (k === "rust-panic" || errorType === "panic") return "rust-panic";
  if (k === "uncaught-exception" || k === "unhandled-rejection") return k;
  return "other";
}

/** Total `data.rows` across a parsed project's nodes (frozen snapshots
 *  excluded — they duplicate the same rows). Guarded: any shape other
 *  than the expected one counts as 0, never throws. The payload itself
 *  is only read for array lengths; nothing about it is retained. */
export function countProjectDataRows(payload: unknown): number {
  try {
    if (typeof payload !== "object" || payload === null) return 0;
    const nodes = (payload as { nodes?: unknown }).nodes;
    if (typeof nodes !== "object" || nodes === null) return 0;
    let total = 0;
    for (const node of Object.values(nodes as Record<string, unknown>)) {
      const rows = (node as { data?: { rows?: unknown } } | null)?.data?.rows;
      if (Array.isArray(rows)) total += rows.length;
    }
    return total;
  } catch {
    return 0;
  }
}

// ── Storage (fail-silent; seam is globalThis.localStorage) ─────────────

interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function storageOrNull(): MinimalStorage | null {
  try {
    const s = (globalThis as { localStorage?: MinimalStorage }).localStorage;
    return s && typeof s.getItem === "function" && typeof s.setItem === "function" ? s : null;
  } catch {
    return null;
  }
}

/** Local calendar day as `YYYY-MM-DD` (the finest timestamp telemetry
 *  may keep). Invalid dates fall back to the epoch day. */
export function telemetryDayOf(when: Date = new Date()): string {
  try {
    const y = when.getFullYear();
    const m = String(when.getMonth() + 1).padStart(2, "0");
    const d = String(when.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  } catch {
    return "1970-01-01";
  }
}

/** Whether the reliability category is consented. Default OFF. */
export function loadTelemetryReliabilityConsent(): boolean {
  try {
    return storageOrNull()?.getItem(TELEMETRY_RELIABILITY_CONSENT_KEY) === "1";
  } catch {
    return false;
  }
}

/** Persist consent. Turning OFF discards every queued rollup and the
 *  pending-session marker at once (the category stops collecting
 *  immediately and keeps nothing). Never throws. */
export function saveTelemetryReliabilityConsent(on: boolean): void {
  try {
    const s = storageOrNull();
    if (s) s.setItem(TELEMETRY_RELIABILITY_CONSENT_KEY, on ? "1" : "0");
    if (!on) clearTelemetryReliabilityData();
  } catch {
    // Consent that cannot be stored reads as off — the safe direction.
  }
  try {
    if (typeof window !== "undefined") window.dispatchEvent(new Event(TELEMETRY_RELIABILITY_CHANGED_EVENT));
  } catch {
    // No window (tests/SSR): nobody to notify.
  }
}

/** Discard all queued reliability data (keeps the consent choice). */
export function clearTelemetryReliabilityData(): void {
  try {
    storageOrNull()?.removeItem(TELEMETRY_RELIABILITY_KEY);
  } catch {
    // Nothing stored is the goal; a throwing store is already there.
  }
}

export function emptyReliabilityRollup(): ReliabilityRollup {
  return {
    sessionsStarted: 0,
    cleanExits: 0,
    crashes: 0,
    errorClasses: {},
    coldStartBucket: {},
    largeOpenBuckets: {},
    updateStages: { check: { ok: 0, fail: 0 }, download: { ok: 0, fail: 0 }, install: { ok: 0, fail: 0 }, relaunch: { ok: 0, fail: 0 } },
    refusedLaunches: 0,
  };
}

function cleanCount(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return 0;
  return Math.min(Math.floor(value), MAX_COUNT);
}

/** Rebuild a rollup from stored JSON keeping ONLY enumerated fields
 *  with sane counts. Unknown keys — however they got there — can
 *  never reach a payload. */
function sanitizeRollup(value: unknown): ReliabilityRollup {
  const out = emptyReliabilityRollup();
  if (typeof value !== "object" || value === null) return out;
  const v = value as Record<string, unknown>;
  out.sessionsStarted = cleanCount(v.sessionsStarted);
  out.cleanExits = cleanCount(v.cleanExits);
  out.crashes = cleanCount(v.crashes);
  out.refusedLaunches = cleanCount(v.refusedLaunches);
  if (typeof v.errorClasses === "object" && v.errorClasses !== null) {
    const src = v.errorClasses as Record<string, unknown>;
    for (const cls of ERROR_CLASSES) {
      const n = cleanCount(src[cls]);
      if (n > 0) out.errorClasses[cls] = n;
    }
  }
  if (typeof v.coldStartBucket === "object" && v.coldStartBucket !== null) {
    const src = v.coldStartBucket as Record<string, unknown>;
    for (const b of DURATION_BUCKETS) {
      const n = cleanCount(src[b]);
      if (n > 0) out.coldStartBucket[b] = n;
    }
  }
  if (typeof v.largeOpenBuckets === "object" && v.largeOpenBuckets !== null) {
    const src = v.largeOpenBuckets as Record<string, unknown>;
    for (const rb of ROWS_BUCKETS) {
      const inner = src[rb];
      if (typeof inner !== "object" || inner === null) continue;
      const innerRec = inner as Record<string, unknown>;
      for (const tb of DURATION_BUCKETS) {
        const n = cleanCount(innerRec[tb]);
        if (n > 0) (out.largeOpenBuckets[rb] ??= {})[tb] = n;
      }
    }
  }
  if (typeof v.updateStages === "object" && v.updateStages !== null) {
    const src = v.updateStages as Record<string, unknown>;
    for (const stage of UPDATE_STAGES) {
      const s = src[stage];
      if (typeof s !== "object" || s === null) continue;
      const rec = s as Record<string, unknown>;
      out.updateStages[stage] = { ok: cleanCount(rec.ok), fail: cleanCount(rec.fail) };
    }
  }
  return out;
}

interface ReliabilityState {
  pendingDay: string | null;
  /** Sweep 132: the window label owning the pending session, and the
   *  labels currently open — closing the owner hands the marker to a
   *  surviving window instead of clearing it (labels only, local-only,
   *  never sent; null/absent on pre-132 state and outside the shell). */
  pendingOwner: string | null;
  openWindows: string[];
  days: Record<string, ReliabilityRollup>;
}

function emptyState(): ReliabilityState {
  return { pendingDay: null, pendingOwner: null, openWindows: [], days: {} };
}

const WINDOW_LABEL_RE = /^project-\d+$/;

function loadState(): ReliabilityState {
  try {
    const raw = storageOrNull()?.getItem(TELEMETRY_RELIABILITY_KEY);
    if (!raw) return emptyState();
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return emptyState();
    const rec = parsed as Record<string, unknown>;
    const state = emptyState();
    if (typeof rec.pendingDay === "string" && DAY_RE.test(rec.pendingDay)) state.pendingDay = rec.pendingDay;
    if (typeof rec.pendingOwner === "string" && WINDOW_LABEL_RE.test(rec.pendingOwner)) state.pendingOwner = rec.pendingOwner;
    if (Array.isArray(rec.openWindows)) {
      state.openWindows = [...new Set(rec.openWindows.filter((w): w is string => typeof w === "string" && WINDOW_LABEL_RE.test(w)))];
    }
    if (typeof rec.days === "object" && rec.days !== null) {
      for (const [day, rollup] of Object.entries(rec.days as Record<string, unknown>)) {
        if (DAY_RE.test(day)) state.days[day] = sanitizeRollup(rollup);
      }
    }
    return state;
  } catch {
    return emptyState();
  }
}

function dayAtLeastDaysBefore(day: string, daysBefore: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) - daysBefore);
  return telemetryDayOf(dt);
}

function saveState(state: ReliabilityState): void {
  try {
    // Prune by the newest stored day so clock skew cannot prune all.
    const dayKeys = Object.keys(state.days).sort();
    const newest = dayKeys[dayKeys.length - 1];
    if (newest) {
      const cutoff = dayAtLeastDaysBefore(newest, MAX_AGE_DAYS);
      for (const day of dayKeys) if (day < cutoff) delete state.days[day];
    }
    storageOrNull()?.setItem(
      TELEMETRY_RELIABILITY_KEY,
      JSON.stringify({ v: 1, pendingDay: state.pendingDay, pendingOwner: state.pendingOwner, openWindows: state.openWindows, days: state.days }),
    );
  } catch {
    // Full/unavailable storage: counts are simply lost (fail-silent).
  }
}

function bump<K extends "errorClasses" | "coldStartBucket">(rollup: ReliabilityRollup, field: K, key: string): void {
  const rec = rollup[field] as Record<string, number>;
  rec[key] = Math.min((rec[key] ?? 0) + 1, MAX_COUNT);
}

/** Apply `fn` to today's (or `when`'s day) rollup and persist.
 *  Consent OFF returns before touching storage at all. */
function mutate(when: Date | undefined, fn: (rollup: ReliabilityRollup) => void): void {
  try {
    if (!loadTelemetryReliabilityConsent()) return;
    const state = loadState();
    const day = telemetryDayOf(when ?? new Date());
    const rollup = state.days[day] ?? emptyReliabilityRollup();
    fn(rollup);
    state.days[day] = rollup;
    saveState(state);
  } catch {
    // Fail-silent: a telemetry failure is never the app's failure.
  }
}

// ── Session markers (crash-free ratio inputs) ──────────────────────────

const exitListenerLabels = new Set<string | null>();

/** Mark a clean exit for the pending session day, if any. Wired to
 *  `pagehide`/`beforeunload` by beginTelemetrySession: a clean window
 *  close (or reload — indistinguishable without IDs, and harmless: the
 *  reload's own start is counted next launch) clears the marker; a
 *  crash/kill leaves it for the next launch to count as a crash. */
export function markCleanExit(windowLabel?: string | null): void {
  try {
    if (!loadTelemetryReliabilityConsent()) return;
    const state = loadState();
    if (windowLabel != null) state.openWindows = state.openWindows.filter((w) => w !== windowLabel);
    if (!state.pendingDay) {
      saveState(state);
      return;
    }
    // Sweep 131/132: only the owning window clears the marker — a
    // sibling closing must not mask a crash. When the owner closes
    // with siblings still open, ownership transfers to a survivor
    // (no clean exit counted yet): clearing here left the surviving
    // window's session uncounted and its crash invisible. The flush
    // gate stays project-1-only, so a transferred session's payload
    // waits for the next project-1 launch.
    // A pre-132 marker has no owner recorded: it was project-1's.
    const isOwner = windowLabel == null || (state.pendingOwner ?? "project-1") === windowLabel;
    if (!isOwner) {
      saveState(state);
      return;
    }
    if (state.openWindows.length > 0) {
      state.pendingOwner = state.openWindows[0]!;
      saveState(state);
      return;
    }
    const rollup = state.days[state.pendingDay] ?? emptyReliabilityRollup();
    rollup.cleanExits = Math.min(rollup.cleanExits + 1, MAX_COUNT);
    state.days[state.pendingDay] = rollup;
    state.pendingDay = null;
    state.pendingOwner = null;
    saveState(state);
  } catch {
    // Fail-silent.
  }
}

/** Begin a session: a still-pending marker from an earlier day/session
 *  means that session never exited cleanly → one crash, attributed to
 *  the day it started. Then count this start and set the marker.
 *  Registers the clean-exit listeners once per label. The first window
 *  to begin owns the marker (sweep 131/132); siblings register presence
 *  only, so they can neither inflate sessions nor mask a crash, and the
 *  owner hands off to a survivor on close. */
export function beginTelemetrySession(when: Date = new Date(), windowLabel?: string | null): void {
  try {
    if (!loadTelemetryReliabilityConsent()) return;
    const state = loadState();
    const today = telemetryDayOf(when);
    // Sweep 131/132: every project window runs main.tsx, so an ungated
    // begin counted one session per window opened. The first window to
    // begin owns the marker; siblings only register presence (so the
    // owner can hand off on close, markCleanExit). A begin by the
    // owner label with a marker still pending is a relaunch after a
    // crash — count it as before. Null/omitted (tests, web) keeps the
    // single-window path.
    // Sweep 133: project-1 is the launch window. If it begins while
    // the marker is owned by another window and project-1 is not
    // itself open, the previous instance is gone (the owner crashed
    // after a handoff, or closed without clearing): treating this
    // as a sibling wedged the marker forever — every later launch
    // also began as project-1, was filed as a sibling of the dead
    // owner, and sessions/crashes froze. A project-1 begin in that
    // state is a relaunch: count the crash and start fresh below.
    const relaunch =
      windowLabel === "project-1" && !state.openWindows.includes(windowLabel);
    if (
      state.pendingDay &&
      windowLabel != null &&
      !relaunch &&
      (state.pendingOwner ?? "project-1") !== windowLabel
    ) {
      if (!state.openWindows.includes(windowLabel)) state.openWindows.push(windowLabel);
      saveState(state);
    } else {
      if (state.pendingDay) {
        const crashed = state.days[state.pendingDay] ?? emptyReliabilityRollup();
        crashed.crashes = Math.min(crashed.crashes + 1, MAX_COUNT);
        state.days[state.pendingDay] = crashed;
      }
      const rollup = state.days[today] ?? emptyReliabilityRollup();
      rollup.sessionsStarted = Math.min(rollup.sessionsStarted + 1, MAX_COUNT);
      state.days[today] = rollup;
      state.pendingDay = today;
      state.pendingOwner = windowLabel ?? null;
      // A counted start supersedes any stale presence list (a crash
      // leaves labels of windows that no longer exist).
      state.openWindows = windowLabel != null ? [windowLabel] : [];
      saveState(state);
    }
    const label = windowLabel ?? null;
    if (!exitListenerLabels.has(label) && typeof window !== "undefined" && typeof window.addEventListener === "function") {
      exitListenerLabels.add(label);
      window.addEventListener("pagehide", () => markCleanExit(windowLabel));
      window.addEventListener("beforeunload", () => markCleanExit(windowLabel));
    }
  } catch {
    // Fail-silent.
  }
}

// ── Counter recorders (all consent-checked, all fail-silent) ───────────

/** Count one captured error by taxonomy class only. Feed it the
 *  error-log kind/error_type; messages and names never reach here. */
export function recordErrorClass(kind: unknown, errorType?: unknown, when?: Date): void {
  const cls = classifyErrorClass(kind, errorType);
  mutate(when, (r) => bump(r, "errorClasses", cls));
}

const MODULE_LOADED_AT = typeof performance !== "undefined" ? performance.now() : Date.now();

/** Record a cold-start duration (ms). Non-finite/negative input is a
 *  poisoned seam value and is dropped, never bucketed as "fast". */
export function recordColdStartMs(ms: unknown, when?: Date): void {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return;
  const bucket = durationBucketOf(ms);
  mutate(when, (r) => bump(r, "coldStartBucket", bucket));
}

/** Record "time from navigation/module start to first interactive":
 *  call once after the first render (main.tsx). `elapsedMs` may be
 *  supplied by tests; production measures from this module's load. */
export function noteColdStartInteractive(elapsedMs?: number, when?: Date): void {
  try {
    const ms = elapsedMs ?? (typeof performance !== "undefined" ? performance.now() - MODULE_LOADED_AT : Date.now() - MODULE_LOADED_AT);
    recordColdStartMs(ms, when);
  } catch {
    // Fail-silent.
  }
}

/** Record one completed project open: total data rows × parse
 *  duration. Both inputs must be finite and non-negative; anything
 *  else (NaN from a broken timer, a crafted value) is dropped. */
export function recordLargeOpen(rowsTotal: unknown, durationMs: unknown, when?: Date): void {
  if (typeof rowsTotal !== "number" || !Number.isFinite(rowsTotal) || rowsTotal < 0) return;
  if (typeof durationMs !== "number" || !Number.isFinite(durationMs) || durationMs < 0) return;
  const rb = rowsBucketOf(rowsTotal);
  const tb = durationBucketOf(durationMs);
  mutate(when, (r) => {
    const inner = (r.largeOpenBuckets[rb] ??= {});
    inner[tb] = Math.min((inner[tb] ?? 0) + 1, MAX_COUNT);
  });
}

/** Count one updater stage outcome. Unknown stage/outcome values
 *  (poisoned seams) are dropped. Refusals that are not failures —
 *  e.g. "already downloading in another window" — are the CALLER's
 *  call not to record (updates.ts), because the owning window counts
 *  the real outcome. */
export function recordUpdateStage(stage: unknown, outcome: unknown, when?: Date): void {
  if (typeof stage !== "string" || !(UPDATE_STAGES as readonly string[]).includes(stage)) return;
  if (outcome !== "ok" && outcome !== "fail") return;
  const s = stage as UpdateStage;
  const o = outcome as UpdateOutcome;
  mutate(when, (r) => {
    r.updateStages[s][o] = Math.min(r.updateStages[s][o] + 1, MAX_COUNT);
  });
}

/** Count one shell-refused GUI launch (seq 788). Exists in the schema
 *  today; no frontend caller exists because the refusal exits the
 *  process before any window/webview can run (session gate) — the
 *  native bridge that would call this is Lane A/D remainder. */
export function recordRefusedLaunch(when?: Date): void {
  mutate(when, (r) => {
    r.refusedLaunches = Math.min(r.refusedLaunches + 1, MAX_COUNT);
  });
}

// ── Reads for the payload builder / inspection UI ──────────────────────

/** The sanitized rollup for `day` (default: today); an all-zero
 *  rollup when nothing is stored or consent is off... (consent is
 *  checked by the builder before sending; reads here are local-only
 *  inspection, e.g. the user's own queue view). Never throws. */
export function getReliabilityRollup(day?: string, when: Date = new Date()): ReliabilityRollup {
  try {
    const state = loadState();
    const key = day && DAY_RE.test(day) ? day : telemetryDayOf(when);
    const rollup = state.days[key];
    return rollup ? sanitizeRollup(rollup) : emptyReliabilityRollup();
  } catch {
    return emptyReliabilityRollup();
  }
}

/** The full sanitized local queue (pending marker + per-day rollups),
 *  for the inspect-and-delete UI (Lane D). Counts/dates only. */
export function peekReliabilityState(): ReliabilityState {
  try {
    return loadState();
  } catch {
    return emptyState();
  }
}
