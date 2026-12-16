// Telemetry consent (Round 10): the opt-in switches, the first-run ask,
// and the "exactly what is sent" preview source. Consent is per category
// (usage / reliability), default OFF, separately toggleable — turning a
// category off stops its collection AND discards its queued payloads and
// rollup on this machine, immediately. The existing update-check ping is
// unchanged by anything here: it carries only app version + platform and
// is not part of this consent.
//
// Everything here is localStorage-backed and never throws: a consent read
// that fails reads OFF (the safe direction), and every write is
// best-effort. The payload shape, queue, and rollup storage live in
// telemetry-schema.ts (Lane A); this module is the consent layer over it.
import { currentPlatform } from "./channel";
import {
  buildSampleTelemetryPayload,
  buildTelemetryPayload,
  clearTelemetryRollupCategory,
  discardTelemetryCategoryFromQueue,
  loadTelemetryLastSentDay,
  loadTelemetryRollups,
  type TelemetryArch,
  type TelemetryCategory,
  type TelemetryContext,
  type TelemetryPayload,
} from "./telemetry-schema";
import { version as APP_VERSION } from "../../package.json";

/** Consent keys: "1" means on; anything else (including absent) is off. */
export const TELEMETRY_USAGE_KEY = "titer.telemetry.usage";
export const TELEMETRY_RELIABILITY_KEY = "titer.telemetry.reliability";
/** The first-run ask was answered or dismissed — persisted forever, so
 *  the ask never repeats. */
export const TELEMETRY_ASKED_KEY = "titer.telemetry.asked";

/** Dispatched after any consent change, so open surfaces re-read. */
export const TELEMETRY_CONSENT_CHANGED_EVENT = "titer:telemetry-consent-changed";

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // Not kept: the safe default (off) applies next launch.
  }
}

function dispatchChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TELEMETRY_CONSENT_CHANGED_EVENT));
}

/** Whether usage telemetry is consented — false unless explicitly on. */
export function loadTelemetryUsage(): boolean {
  return readFlag(TELEMETRY_USAGE_KEY);
}

/** Whether reliability telemetry is consented — false unless explicitly on. */
export function loadTelemetryReliability(): boolean {
  return readFlag(TELEMETRY_RELIABILITY_KEY);
}

/** Both consent switches as the shared schema names them: defaults are
 *  telemetryUsage=false, telemetryReliability=false. */
export function loadTelemetryConsent(): { usage: boolean; reliability: boolean } {
  return { usage: loadTelemetryUsage(), reliability: loadTelemetryReliability() };
}

const KEY_FOR: Record<TelemetryCategory, string> = {
  usage: TELEMETRY_USAGE_KEY,
  reliability: TELEMETRY_RELIABILITY_KEY,
};

/** Set one category's consent. Turning OFF takes effect at once: queued
 *  payloads lose that category (a payload left with neither is removed)
 *  and the on-device rollup for it is discarded. Turning on only records
 *  the choice — collection is lanes B/C's counters, gated on this flag. */
export function setTelemetryConsent(category: TelemetryCategory, on: boolean): void {
  writeFlag(KEY_FOR[category], on);
  if (!on) {
    discardTelemetryCategoryFromQueue(category);
    clearTelemetryRollupCategory(category);
  }
  dispatchChanged();
}

/** Turn usage consent on/off (see setTelemetryConsent). */
export function saveTelemetryUsage(on: boolean): void {
  setTelemetryConsent("usage", on);
}

/** Turn reliability consent on/off (see setTelemetryConsent). */
export function saveTelemetryReliability(on: boolean): void {
  setTelemetryConsent("reliability", on);
}

/** Whether the first-run telemetry ask has been answered or dismissed. */
export function loadTelemetryAsked(): boolean {
  return readFlag(TELEMETRY_ASKED_KEY);
}

/** Record the first-run ask as settled — forever. Toggling consent in
 *  Preferences never resets this, so the ask cannot nag. */
export function markTelemetryAsked(): void {
  writeFlag(TELEMETRY_ASKED_KEY, true);
  dispatchChanged();
}

/** Whether the first-run ask should show: once, until answered. */
export function shouldAskTelemetry(): boolean {
  return !loadTelemetryAsked();
}

/** Today's local calendar day, YYYY-MM-DD — the finest timestamp
 *  telemetry ever carries. */
export function telemetryToday(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Coarse CPU architecture from the user agent: arm64, x64, or other.
 *  No fingerprinting — three buckets, nothing finer. */
export function telemetryArch(userAgent?: string): TelemetryArch {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  if (/arm/i.test(ua)) return "arm64";
  if (/x86_64|win64|amd64/i.test(ua)) return "x64";
  return "other";
}

/** The build context for a payload built right now: today's day, the
 *  coarse platform/arch, the app version, no OS detail beyond major
 *  (null where the webview offers none honestly). */
export function currentTelemetryContext(
  consented: { usage: boolean; reliability: boolean } = loadTelemetryConsent(),
): TelemetryContext {
  return {
    day: telemetryToday(),
    platform: currentPlatform(),
    arch: telemetryArch(),
    appVersion: APP_VERSION,
    osMajor: null,
    consented,
    lastSentDay: loadTelemetryLastSentDay(),
  };
}

export interface TelemetryPreview {
  payload: TelemetryPayload;
  /** "this-machine" when built from this machine's real rollups,
   *  "example" when those are empty (or nothing is consented) and the
   *  labeled made-of-ones sample stands in. */
  source: "this-machine" | "example";
}

/** The "exactly what is sent" preview: the real builder's output over
 *  this machine's current rollups and consent. When that yields no
 *  category (nothing collected yet, or every switch off), the labeled
 *  example stands in so the user still sees the exact shape. Never
 *  throws; the fallback sample is built to pass the same allowlist. */
export function buildTelemetryPreview(): TelemetryPreview {
  try {
    const ctx = currentTelemetryContext();
    const real = buildTelemetryPayload(loadTelemetryRollups(), ctx);
    if (real && (real.usage !== undefined || real.reliability !== undefined)) {
      return { payload: real, source: "this-machine" };
    }
  } catch {
    // Fall through to the example below.
  }
  const sample = buildSampleTelemetryPayload(currentTelemetryContext({ usage: true, reliability: true }));
  // buildSampleTelemetryPayload cannot return null for a well-formed
  // context; if it somehow does (no localStorage, odd environment), the
  // preview still needs a shape — synthesize the minimal valid one
  // through the builder with a fixed context.
  const payload =
    sample ??
    buildTelemetryPayload(
      { usage: { flowJoUsedDays: 0 } },
      { day: telemetryToday(), platform: "linux", arch: "other", appVersion: APP_VERSION, osMajor: null, consented: { usage: true, reliability: false }, lastSentDay: null },
    )!;
  return { payload, source: "example" };
}
