// Daily telemetry flush (Round 10 composition): build yesterday's
// payload from the consented rollups, queue it, and try to send the
// queue oldest-first. Fail-silent everywhere — telemetry must never
// crash or block startup. The ingest route is live on the channel
// worker (POST /channel/telemetry, docs/telemetry-ingest-server.md);
// sends still fail quietly when offline and payloads wait in the
// inspectable on-device queue (Preferences shows and can delete
// them); nothing is lost and nothing leaves the machine without
// consent.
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
import { buildUsageRollup, resetUsageAfterSuccessfulSend } from "./telemetry-usage";
import { getReliabilityRollup } from "./telemetry-reliability";
import { postTelemetryJson, sendTelemetryPayload } from "./telemetry-send";

export type TelemetryFlushOutcome = "off" | "sent" | "queued" | "idle";

export interface TelemetryFlushDeps {
  /** One POST of a JSON string; resolves true only on a 2xx answer. */
  post?: (url: string, body: string) => Promise<boolean>;
  /** Local today (YYYY-MM-DD); injectable for pins. */
  today?: string;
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
export async function flushTelemetryQueue(deps: TelemetryFlushDeps = {}): Promise<TelemetryFlushOutcome> {
  try {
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
        if (payload.usage !== undefined) resetUsageAfterSuccessfulSend();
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
  }
}
