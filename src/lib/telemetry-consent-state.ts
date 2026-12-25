// Telemetry consent state (default-on migration, Smit Dec 22 2026):
// the single tri-state resolver every consent reader shares — the
// consent UI (telemetry-consent.ts), the usage collector's preference
// (preferences.ts), the schema builder's consent read
// (telemetry-schema.ts), and the reliability collector
// (telemetry-reliability.ts). Before this module each reader spelled
// `=== "1"` itself; with a default that depends on stored history,
// four copies would drift into collecting under one rule and sending
// under another.
//
// Stored values per category key:
//   "1"    explicit ON  (user turned it on, or kept the default on)
//   "0"    explicit OFF (user turned it off — never silently flipped)
//   absent UNSET        (no choice ever recorded for this category)
//
// Resolution:
//   explicit value wins, always.
//   UNSET reads ON only when the first-run telemetry notice has never
//   been settled (TELEMETRY_ASKED_KEY absent): a new install, or an
//   upgrade from before the ask existed. The notice shows on that
//   first run and materializes the choice (keep-on writes "1" for
//   still-unset categories; turn-off writes "0").
//   UNSET with the ask settled reads OFF: under the old opt-in model
//   the ask's "Not now" (and enabling only the other category) left
//   this key absent — that was a decline, and a decline stays off.
//   Storage that throws reads OFF (the safe direction).
//
// Writes are verified by read-back (`writeTelemetryCategoryFlag`):
// a choice that cannot be persisted is held as a session override
// so it still reads as chosen in this run — turning OFF with a
// throwing store must not resolve back ON under the never-asked
// default — without settling the notice marker or flipping the
// other category. The notice stays unsettled, so the choice is
// re-asked (and persistence retried) next launch.
//
// This module is import-free and never throws, so every layer —
// including the schema/ingest side — can share it.

export const TELEMETRY_USAGE_KEY = "titer.telemetry-usage";
export const TELEMETRY_RELIABILITY_KEY = "titer.telemetry-reliability";
/** The first-run telemetry notice/ask was settled — persisted forever,
 *  so it never repeats. Also the migration marker that distinguishes
 *  "never asked" (unset ⇒ default on) from "asked and declined"
 *  (unset ⇒ stays off). */
export const TELEMETRY_ASKED_KEY = "titer.telemetry.asked";

export type TelemetryConsentCategory = "usage" | "reliability";

const KEY_FOR: Record<TelemetryConsentCategory, string> = {
  usage: TELEMETRY_USAGE_KEY,
  reliability: TELEMETRY_RELIABILITY_KEY,
};

/** Raw stored value: the string, null when absent, undefined when
 *  storage itself is unavailable/throwing. */
function readRaw(key: string): string | null | undefined {
  try {
    const s = (globalThis as { localStorage?: Storage }).localStorage;
    if (!s || typeof s.getItem !== "function") return undefined;
    return s.getItem(key);
  } catch {
    return undefined;
  }
}

/** Whether the first-run telemetry notice/ask has been settled. */
export function telemetryNoticeSettled(): boolean {
  return readRaw(TELEMETRY_ASKED_KEY) === "1";
}

/** Session overrides for choices whose persistence failed
 *  verification, keyed by category, with the raw stored value
 *  seen at failure time. Cleared by the next verified write for
 *  that category, by a cross-window `storage` event for its key,
 *  or when the stored value changes underneath it (another
 *  window's persisted choice wins). A whole-storage clear
 *  (storage event key null) does not clear them: it re-anchors
 *  each override's raw-at-failure to absent, since the clear
 *  removed the persisted value the override was recorded
 *  against (sweep 171). */
const sessionOverrides = new Map<
  TelemetryConsentCategory,
  { on: boolean; rawAtFailure: string | null | undefined }
>();

/** Drop a session override (cross-window sync: the persisted value
 *  another window just wrote is the authority now). */
export function clearTelemetrySessionOverride(key: string | null): void {
  if (key === null) {
    // Sweep 170: a whole-storage clear in another window removes
    // persisted choices, but a session override is this window's
    // own unpersisted choice — dropping it here resolved an
    // explicit turn-off back ON under the never-asked default.
    // The override is now the only record of the choice; keep it.
    // Sweep 171: keeping it verbatim was not enough when the
    // override was recorded against a persisted value (e.g. an
    // explicit "1" whose turn-off write threw): after the clear
    // the raw value is absent, which no longer matched
    // rawAtFailure, so the next read dropped the override as
    // "stored value moved" and resolved back ON. Re-anchor each
    // override to absent — the clear is what moved the value,
    // and the session choice still stands over it.
    for (const override of sessionOverrides.values()) override.rawAtFailure = null;
    return;
  }
  for (const category of ["usage", "reliability"] as const) {
    if (KEY_FOR[category] === key) sessionOverrides.delete(category);
  }
}

/** Write one flag and verify it by read-back (an OFF write
 *  retries once after a remove). Returns true only when the persisted value is the
 *  intended one. Never throws. A value already persisted as intended
 *  is verified as-is (sweep 167): re-writing it through a throwing
 *  `setItem` must not fall into the OFF retry's remove, which deleted
 *  an explicit "0" and let the never-asked default flip it back on. */
export function writeTelemetryFlag(key: string, on: boolean): boolean {
  const want = on ? "1" : "0";
  if (readRaw(key) === want) return true;
  const attempt = (): boolean => {
    try {
      const s = (globalThis as { localStorage?: Storage }).localStorage;
      if (!s || typeof s.setItem !== "function") return readRaw(key) === want;
      s.setItem(key, want);
    } catch {
      // A throw after the value landed (or over an equal value a
      // concurrent writer just persisted) is still verified.
      return readRaw(key) === want;
    }
    return readRaw(key) === want;
  };
  if (attempt()) return true;
  if (on) return false; // never remove a prior explicit "0" on a failed "1"
  if (readRaw(key) === want) return true; // never remove an equal value
  try {
    (globalThis as { localStorage?: Storage }).localStorage?.removeItem(key);
  } catch {
    // The retry below is the last attempt either way.
  }
  return attempt();
}

/** Persist one category's choice, verified. On failure the choice
 *  is held as a session override (reads as chosen this run, the
 *  other category and the notice marker untouched) and false is
 *  returned so callers that settle the notice can leave it
 *  unsettled. Never throws. */
export function writeTelemetryCategoryFlag(category: TelemetryConsentCategory, on: boolean): boolean {
  if (writeTelemetryFlag(KEY_FOR[category], on)) {
    sessionOverrides.delete(category);
    return true;
  }
  sessionOverrides.set(category, { on, rawAtFailure: readRaw(KEY_FOR[category]) });
  return false;
}

/** The stored choice for a category before defaults apply:
 *  true/false for an explicit "1"/"0" (or a session override whose
 *  persistence failed), null when unset (absent or an unusable
 *  value), undefined when storage throws. */
export function storedTelemetryChoice(category: TelemetryConsentCategory): boolean | null | undefined {
  const raw = readRaw(KEY_FOR[category]);
  if (raw === undefined) return undefined;
  const override = sessionOverrides.get(category);
  if (override !== undefined) {
    if (raw === override.rawAtFailure) return override.on;
    // Sweep 170: storage throwing at failure time (rawAtFailure
    // undefined) then recovering to absent (null) — or the reverse
    // — is not a persisted choice moving underneath the override;
    // no value was recorded either way, so the session choice
    // still stands instead of resolving back to the default.
    const noValue = (v: string | null | undefined) => v === null || v === undefined;
    if (noValue(raw) && noValue(override.rawAtFailure)) return override.on;
    sessionOverrides.delete(category); // stored value moved: it wins
  }
  if (raw === "1") return true;
  if (raw === "0") return false;
  return null;
}

/** Whether a category is on, applying the default-on migration:
 *  explicit choice wins; unset is on only before the first-run
 *  notice has ever been settled; a settled ask with no explicit
 *  choice is a prior decline and stays off; broken storage is off. */
export function telemetryCategoryOn(category: TelemetryConsentCategory): boolean {
  const stored = storedTelemetryChoice(category);
  if (stored !== null) return stored === true;
  return !telemetryNoticeSettled();
}

/** Both categories as the shared schema names them. */
export function telemetryConsentState(): { usage: boolean; reliability: boolean } {
  return { usage: telemetryCategoryOn("usage"), reliability: telemetryCategoryOn("reliability") };
}
