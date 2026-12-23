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

/** The stored choice for a category before defaults apply:
 *  true/false for an explicit "1"/"0", null when unset (absent or an
 *  unusable value), undefined when storage throws. */
export function storedTelemetryChoice(category: TelemetryConsentCategory): boolean | null | undefined {
  const raw = readRaw(KEY_FOR[category]);
  if (raw === undefined) return undefined;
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
