// Client sender for the daily telemetry payload (Round 10, Lane E).
//
// Minimal by design: Lane D owns queue/consent UI; this module owns only
// the wire step — at most one batched POST per day, derived from the
// existing channel host (src/lib/channel.ts), fail-silent everywhere.
// Telemetry must NEVER crash or block the app: every path here resolves
// quietly, offline is a silent no-op, and nothing throws to the caller.
//
// Endpoint: CHANNEL_MANIFEST_URL is https://titer.smitpatel.net/channel/
// version.json; the ingest path is its sibling /channel/telemetry on the
// same host. The host serves it from the first-party channel worker
// (outside this repo — see docs/telemetry-ingest-server.md).
//
// Transport note: the channel manifest fetch goes through the shell's
// curl because the webview enforces CORS and the channel host sends no
// Access-Control-Allow-Origin (see channel.ts). The same constraint will
// apply here: production wiring should either route this POST through
// the shell like the manifest fetch, or have the worker answer CORS for
// this one path. The `post` seam below is where that choice lands; the
// default uses fetch, which fails silent in the webview until then —
// which is the correct privacy-safe failure mode (nothing sends, nothing
// breaks), never a reason to loosen the allowlist client-side.

import { CHANNEL_MANIFEST_URL } from "./channel";
import { validateTelemetryPayload, type TelemetryPayload } from "./telemetry-ingest";

/** The ingest endpoint: same first-party channel host, sibling path.
 *  Derived from CHANNEL_MANIFEST_URL so a channel host change moves
 *  telemetry with it — no second production URL is invented here. */
export const TELEMETRY_INGEST_URL: string = (() => {
  const u = new URL(CHANNEL_MANIFEST_URL);
  u.pathname = "/channel/telemetry";
  u.search = "";
  return u.toString();
})();

/** localStorage key holding the last day (YYYY-MM-DD) a payload was
 *  accepted by the server. Lane A/D may rename the queue keys; this
 *  last-sent marker is the ≤1/day guard and must stay a plain day. */
export const TELEMETRY_LAST_SENT_KEY = "titer.telemetryLastSentDay";

export type TelemetrySendOutcome =
  | "sent"
  | "already-sent-today"
  | "invalid-payload"
  | "failed";

export interface TelemetrySendDeps {
  /** One POST of a JSON string; resolves true only on a 2xx answer. */
  post: (url: string, body: string) => Promise<boolean>;
  /** Day marker storage; defaults to localStorage when present. */
  storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void };
  lastSentKey?: string;
}

function defaultStorage(): TelemetrySendDeps["storage"] {
  try {
    if (typeof localStorage !== "undefined") return localStorage;
  } catch {
    // Storage denied (private mode, tests): sending still works once.
  }
  return undefined;
}

/** Send one daily payload if its day has not already been sent.
 *  Validates against the server allowlist BEFORE posting — a payload
 *  the server would reject never leaves the machine, and a poisoned
 *  rollup (injected names/paths/free text) fails here first. Never
 *  throws; offline/HTTP failure resolves "failed" and does NOT mark the
 *  day, so a later launch retries. */
export async function sendTelemetryPayload(
  payload: TelemetryPayload,
  deps: TelemetrySendDeps,
): Promise<TelemetrySendOutcome> {
  try {
    const storage = deps.storage ?? defaultStorage();
    const key = deps.lastSentKey ?? TELEMETRY_LAST_SENT_KEY;
    try {
      if (storage?.getItem(key) === payload.day) return "already-sent-today";
    } catch {
      // Unreadable storage: fall through and send; the server-side
      // rate limit is the backstop.
    }
    const checked = validateTelemetryPayload(payload);
    if (!checked.ok) return "invalid-payload";
    const ok = await deps.post(TELEMETRY_INGEST_URL, JSON.stringify(checked.payload));
    if (!ok) return "failed";
    try { storage?.setItem(key, payload.day); } catch { /* marker is best-effort */ }
    return "sent";
  } catch {
    return "failed";
  }
}

/** Production post via fetch with a short timeout. Fail-silent: any
 *  network/CORS/timeout error resolves false. See the transport note
 *  above on why the shell may own this in production instead. */
export async function postTelemetryJson(url: string, body: string): Promise<boolean> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
