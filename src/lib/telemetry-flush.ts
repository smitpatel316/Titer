// Daily telemetry flush (Round 10 composition): build yesterday's
// payload from the consented rollups, queue it, and try to send the
// queue oldest-first. Fail-silent everywhere — telemetry must never
// crash or block startup. The ingest route is live on the channel
// worker (POST /channel/telemetry, docs/telemetry-ingest-server.md);
// sends still fail quietly when offline and payloads wait in the
// inspectable on-device queue (Preferences shows and can delete
// them); nothing is lost and nothing leaves the machine without
// consent — and nothing is built or sent at all until the
// first-run notice has been settled (sweep 163): an unset
// category resolves ON under the default, so without this gate a
// day-2 startup flush sent before the notice was ever answered,
// contradicting the notice's guarantee. Collection may run while
// the notice is pending; the counters simply wait on-device.
import {
  buildTelemetryPayload,
  enqueueTelemetryPayload,
  loadTelemetryLastSentDay,
  loadTelemetryQueue,
  loadTelemetryQueueState,
  markTelemetryDaySent,
  saveTelemetryQueueState,
} from "./telemetry-schema";
import { currentTelemetryContext, loadTelemetryConsent, telemetryToday } from "./telemetry-consent";
import { telemetryNoticeSettled } from "./telemetry-consent-state";
import { buildUsageRollup, resetUsageAfterSuccessfulSend } from "./telemetry-usage";
import { getReliabilityRollup } from "./telemetry-reliability";
import { postTelemetryJson, sendTelemetryPayload } from "./telemetry-send";

export type TelemetryFlushOutcome = "off" | "sent" | "queued" | "idle";

export interface TelemetryFlushDeps {
  /** One POST of a JSON string; resolves true only on a 2xx answer. */
  post?: (url: string, body: string) => Promise<boolean>;
  /** Local today (YYYY-MM-DD); injectable for pins. */
  today?: string;
  /** This window's label ("project-1", "project-2"…), or null/omitted
   *  outside the shell (tests, web). Sweep 131: only the first project
   *  window flushes — every window runs main.tsx, so an ungated flush
   *  POSTed the same queued day once per open window. */
  windowLabel?: string | null;
}

/** Cross-window single-flight lock (sweep 131): the designated-window
 *  gate above stops the ordinary duplicate, but two flushes can still
 *  race (a reload of project-1 beside its predecessor, a second caller
 *  in the same window). A storage lock with an expiry makes one flush
 *  own the queue; a crashed holder's lock lapses instead of wedging
 *  telemetry forever. The token is random per attempt and never sent. */
const FLUSH_LOCK_KEY = "titer.telemetry-flush-lock-v1";
const FLUSH_LOCK_MS = 60_000;
let flushInFlight: Promise<TelemetryFlushOutcome> | null = null;

function acquireFlushLock(): string | null {
  const token = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  try {
    const raw = localStorage.getItem(FLUSH_LOCK_KEY);
    if (raw) {
      const held = JSON.parse(raw) as { at?: unknown };
      // Sweep 132: a future stamp (clock moved back, crafted storage) is
      // expired, not held — age<0 previously wedged every flush until
      // wall-clock passed at+60s, arbitrarily far away. (The storage
      // lock is still not atomic across windows; a duplicate POST from
      // that race is absorbed by the server's already-sent dedup.)
      const age = typeof held.at === "number" ? Date.now() - held.at : Number.NaN;
      if (age >= 0 && age < FLUSH_LOCK_MS) return null;
    }
    localStorage.setItem(FLUSH_LOCK_KEY, JSON.stringify({ token, at: Date.now() }));
    // Read back: a racing window that wrote after us owns the queue.
    const back = JSON.parse(localStorage.getItem(FLUSH_LOCK_KEY) ?? "{}") as { token?: unknown };
    return back.token === token ? token : null;
  } catch {
    return token; // storage unavailable: fail open, designated-window gate still applies
  }
}

function releaseFlushLock(token: string): void {
  try {
    const held = JSON.parse(localStorage.getItem(FLUSH_LOCK_KEY) ?? "{}") as { token?: unknown };
    if (held.token === token) localStorage.removeItem(FLUSH_LOCK_KEY);
  } catch {
    // The expiry above is the backstop.
  }
}

function previousDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const dt = new Date(y!, m! - 1, d! - 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/**
 * One flush attempt, called once at startup. Builds at most one new
 * payload (yesterday's completed day; today's partial counters stay
 * on-device for the preview and tomorrow's payload), then sends the
 * queue oldest-first, stopping at the first failure so days are never
 * reordered. Building transfers ownership of the usage counters to
 * the queued payload: they reset at enqueue, so an offline stretch
 * cannot duplicate them into the next day's payload (each recorded
 * run is sent exactly once, from the payload that owns it). A queued
 * payload the wire gate rejects as invalid is dropped and the flush
 * continues — keeping it would wedge every later day behind it
 * forever. Never throws.
 */
export function flushTelemetryQueue(deps: TelemetryFlushDeps = {}): Promise<TelemetryFlushOutcome> {
  if (deps.windowLabel != null && deps.windowLabel !== "project-1") return Promise.resolve("idle");
  if (flushInFlight) return flushInFlight;
  flushInFlight = flushTelemetryQueueOnce(deps).finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

async function flushTelemetryQueueOnce(deps: TelemetryFlushDeps): Promise<TelemetryFlushOutcome> {
  const lock = acquireFlushLock();
  if (lock === null) {
    try {
      return loadTelemetryQueue().length > 0 ? "queued" : "idle";
    } catch {
      return "idle";
    }
  }
  try {
    // Collect-but-don't-send while the first-run notice is
    // pending: no payload is built and nothing is posted until
    // the user has answered it (or settled the old ask).
    if (!telemetryNoticeSettled()) {
      return loadTelemetryQueue().length > 0 ? "queued" : "idle";
    }
    const consent = loadTelemetryConsent();
    if (!consent.usage && !consent.reliability) return "off";
    const today = deps.today ?? telemetryToday();
    const yesterday = previousDay(today);
    const lastSentDay = loadTelemetryLastSentDay();
    if (lastSentDay !== yesterday && !loadTelemetryQueue().some((p) => p.day === yesterday)) {
      const payload = buildTelemetryPayload(
        {
          usage: buildUsageRollup() ?? undefined,
          reliability: getReliabilityRollup(yesterday),
        },
        { ...currentTelemetryContext(), day: yesterday },
        { consent, lastSentDay },
      );
      if (payload && enqueueTelemetryPayload(payload) && payload.usage !== undefined) {
        // Ownership transfer (see doc comment): the queued payload now
        // holds these counters; draining the accumulator here is what
        // stops the next launch from building a second payload out of
        // the same cumulative counts while this one waits offline.
        resetUsageAfterSuccessfulSend();
      }
    }
    const post = deps.post ?? postTelemetryJson;
    let sentAny = false;
    for (const payload of loadTelemetryQueue()) {
      // Consent can be withdrawn while an earlier POST is in flight;
      // the startup snapshot must not start a new send of a category
      // the user just turned off. Stop draining (the opt-out path has
      // already purged that category from persisted storage).
      const now = loadTelemetryConsent();
      if ((!now.usage && payload.usage !== undefined) || (!now.reliability && payload.reliability !== undefined)) break;
      const outcome = await sendTelemetryPayload(payload, { post });
      if (outcome === "sent" || outcome === "already-sent-today") {
        markTelemetryDaySent(payload.day);
        // No post-send usage reset (sweep 131): enqueue already
        // transferred ownership and drained the accumulator, so
        // anything counted since — including during this POST — is
        // new activity for the next payload. Resetting here wiped it.
        sentAny = true;
      } else if (outcome === "invalid-payload") {
        // The wire gate will never accept this payload (schema drift
        // or a poisoned queue entry). Drop just it and continue with
        // the next day instead of wedging the queue at this head.
        const state = loadTelemetryQueueState();
        state.payloads = state.payloads.filter((p) => p.day !== payload.day);
        saveTelemetryQueueState(state);
      } else {
        break;
      }
    }
    if (sentAny) return "sent";
    return loadTelemetryQueue().length > 0 ? "queued" : "idle";
  } catch {
    return "idle";
  } finally {
    releaseFlushLock(lock);
  }
}
