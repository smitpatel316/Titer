// Telemetry consent: the per-category switches (usage / reliability),
// the first-run notice, and the "exactly what is sent" preview source.
// Since Dec 22 2026 telemetry is ON by default for new installs (and
// for upgrades that never settled the old first-run ask) — an opt-out
// model — while every explicit choice stands forever: a stored "0"
// (turned off, or declined under the old opt-in ask) is never silently
// flipped. The tri-state resolution lives in telemetry-consent-state.ts
// and is shared by every collector/sender reader. Turning a category
// off stops its collection AND discards its queued payloads and rollup
// on this machine, immediately. The existing update-check ping is
// unchanged by anything here: it carries only app version + platform
// and is not part of this consent.
//
// Everything here is localStorage-backed and never throws: a consent
// read whose storage fails reads OFF (the safe direction), and every
// write is best-effort. The payload shape, queue, and rollup storage
// live in telemetry-schema.ts; this module is the consent layer.
import { currentPlatform } from "./channel";
import {
  buildSampleTelemetryPayload,
  buildTelemetryPayload,
  discardQueuedTelemetryCategory,
  loadTelemetryLastSentDay,
  type TelemetryArch,
  type TelemetryCategory,
  type TelemetryContext,
  type TelemetryPayload,
} from "./telemetry-schema";
import {
  clearTelemetrySessionOverride,
  storedTelemetryChoice,
  telemetryCategoryOn,
  telemetryNoticeSettled,
  writeTelemetryCategoryFlag,
  writeTelemetryFlag,
  TELEMETRY_ASKED_KEY,
  TELEMETRY_RELIABILITY_KEY,
  TELEMETRY_USAGE_KEY,
} from "./telemetry-consent-state";
import { buildUsageRollup, discardUsageCounters } from "./telemetry-usage";
import { clearTelemetryReliabilityData, getReliabilityRollup } from "./telemetry-reliability";
import pkg from "../../package.json" with { type: "json" };
const APP_VERSION = pkg.version;

/** Consent keys (single-sourced in telemetry-consent-state.ts):
 *  "1" explicit on, "0" explicit off, absent unset — unset resolves
 *  on only before the first-run notice has ever been settled. */
export { TELEMETRY_ASKED_KEY, TELEMETRY_RELIABILITY_KEY, TELEMETRY_USAGE_KEY };

/** Dispatched after any consent change, so open surfaces re-read. */
export const TELEMETRY_CONSENT_CHANGED_EVENT = "titer:telemetry-consent-changed";

function dispatchChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(TELEMETRY_CONSENT_CHANGED_EVENT));
}

/** Whether a `storage` event's key is a telemetry consent key.
 *  `null` is a whole-storage clear, which settles consent too. */
export function isTelemetryConsentStorageKey(key: string | null): boolean {
  return (
    key === null || key === TELEMETRY_USAGE_KEY || key === TELEMETRY_RELIABILITY_KEY || key === TELEMETRY_ASKED_KEY
  );
}

/** Cross-window consent sync (sweep 131): the consent-changed event
 *  above only fires in the window that made the change, so another
 *  window's Preferences panel (and first-run ask) kept showing the
 *  old switches until reopened. The `storage` event fires in every
 *  OTHER window sharing the origin when localStorage changes —
 *  re-dispatch it as consent-changed there, so every surface that
 *  already listens re-reads. Returns the uninstaller. */
export function installTelemetryConsentStorageSync(
  target: Pick<Window, "addEventListener" | "removeEventListener">,
): () => void {
  const onStorage = (event: Event) => {
    const key = (event as StorageEvent).key;
    if (isTelemetryConsentStorageKey(key)) {
      // Another window's persisted choice wins over a session
      // override whose own persistence failed here.
      clearTelemetrySessionOverride(key);
      dispatchChanged();
    }
  };
  target.addEventListener("storage", onStorage);
  return () => target.removeEventListener("storage", onStorage);
}

if (typeof window !== "undefined") installTelemetryConsentStorageSync(window);

/** Whether usage telemetry is on: explicit choice wins; unset is on
 *  only for a never-asked install (default-on), off after a decline. */
export function loadTelemetryUsage(): boolean {
  return telemetryCategoryOn("usage");
}

/** Whether reliability telemetry is on (same resolution as usage). */
export function loadTelemetryReliability(): boolean {
  return telemetryCategoryOn("reliability");
}

/** Both consent switches as the shared schema names them. */
export function loadTelemetryConsent(): { usage: boolean; reliability: boolean } {
  return { usage: loadTelemetryUsage(), reliability: loadTelemetryReliability() };
}

/** Set one category's consent. Turning OFF takes effect at once: queued
 *  payloads lose that category (a payload left with neither is removed)
 *  and the on-device rollup for it is discarded. Turning on only records
 *  the choice — collection is lanes B/C's counters, gated on this flag.
 *  The write is verified by read-back; a choice that cannot be
 *  persisted is held as a session override (reads as chosen this
 *  run) and false is returned. It never settles the notice marker
 *  as a fallback — that flipped the other category and suppressed
 *  the notice (sweep 163). */
export function setTelemetryConsent(category: TelemetryCategory, on: boolean): boolean {
  const persisted = writeTelemetryCategoryFlag(category, on);
  if (!on) {
    discardQueuedTelemetryCategory(category);
    if (category === "usage") discardUsageCounters();
    else clearTelemetryReliabilityData();
  }
  dispatchChanged();
  return persisted;
}

/** Turn usage consent on/off (see setTelemetryConsent). */
export function saveTelemetryUsage(on: boolean): void {
  setTelemetryConsent("usage", on);
}

/** Turn reliability consent on/off (see setTelemetryConsent). */
export function saveTelemetryReliability(on: boolean): void {
  setTelemetryConsent("reliability", on);
}

/** Whether the first-run telemetry notice/ask has been settled. */
export function loadTelemetryAsked(): boolean {
  return telemetryNoticeSettled();
}

/** Record the first-run notice as settled — forever. Toggling consent
 *  in Preferences never resets this, so the notice cannot nag.
 *  Returns whether the marker persisted (verified by read-back);
 *  on failure the notice simply shows again next launch. */
export function markTelemetryAsked(): boolean {
  const persisted = writeTelemetryFlag(TELEMETRY_ASKED_KEY, true);
  dispatchChanged();
  return persisted;
}

/** Whether the first-run notice should show: once, until settled.
 *  Existing installs that settled the old opt-in ask never see it —
 *  their choice (including a decline) is unchanged by default-on. */
export function shouldAskTelemetry(): boolean {
  return !loadTelemetryAsked();
}

/** Settle the first-run notice. Keep-on materializes the default as
 *  an explicit "1" for each category that is still unset — a category
 *  the user already turned off explicitly in Preferences before
 *  answering stays off. Turn-off writes explicit "0" for both, which
 *  also discards queued payloads and rollups at once.
 *
 *  The settled marker is written only after every category's
 *  effective choice is verified persisted (sweep 163): previously a
 *  keep-on whose "1" writes failed but whose marker succeeded left
 *  unset categories resolving OFF forever — the opposite of the
 *  choice — and a turn-off fallback settled the marker, flipping
 *  the other category and suppressing the notice. On any
 *  persistence failure the notice is left unsettled (it shows
 *  again next launch, when persistence is retried), the choice
 *  still reads as chosen this run via the session override, and
 *  false is returned. */
export function settleTelemetryNotice(keepOn: boolean): boolean {
  let persisted = true;
  if (keepOn) {
    for (const category of ["usage", "reliability"] as const) {
      const choice = storedTelemetryChoice(category);
      // Materialize whichever effective choice this category has:
      // unset defaults on; an explicit/session off stays off. Both
      // must be persisted before the marker can settle, or the
      // settled resolution would invert them.
      if (!setTelemetryConsent(category, choice !== false)) persisted = false;
    }
  } else {
    if (!setTelemetryConsent("usage", false)) persisted = false;
    if (!setTelemetryConsent("reliability", false)) persisted = false;
  }
  if (!persisted) return false;
  return markTelemetryAsked();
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
export function currentTelemetryContext(): TelemetryContext {
  return {
    day: telemetryToday(),
    platform: currentPlatform(),
    arch: telemetryArch(),
    appVersion: APP_VERSION,
    osMajor: null,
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
    const consent = loadTelemetryConsent();
    const real = buildTelemetryPayload(
      {
        usage: consent.usage ? (buildUsageRollup() ?? undefined) : undefined,
        reliability: consent.reliability ? getReliabilityRollup() : undefined,
      },
      currentTelemetryContext(),
      { consent, lastSentDay: loadTelemetryLastSentDay() },
    );
    if (real && (real.usage !== undefined || real.reliability !== undefined)) {
      return { payload: real, source: "this-machine" };
    }
  } catch {
    // Fall through to the example below.
  }
  return { payload: buildSampleTelemetryPayload(), source: "example" };
}
