// Round 10 composition pins: daily flush (standalone:
// node --import tsx tests/plane10/telemetry-flush.ts).
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";
import { setTelemetryConsent, settleTelemetryNotice } from "../../src/lib/telemetry-consent";
import { recordAnalysisRun, readUsageAccumulator } from "../../src/lib/telemetry-usage";
import { loadTelemetryLastSentDay, loadTelemetryQueue } from "../../src/lib/telemetry-schema";

const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  },
});

let pass = 0;
const failures: string[] = [];
async function check(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    pass++;
    process.stdout.write(`PASS ${name}\n`);
  } catch (err) {
    failures.push(name);
    process.stdout.write(`FAIL ${name}: ${err instanceof Error ? err.message : String(err)}\n`);
  }
}
function eq(actual: unknown, expected: unknown, what = "value"): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(`${what}: got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)}`);
  }
}

await check("both categories off (declined under the old ask): flush is a no-op and posts nothing", async () => {
  store.clear();
  store.set("titer.telemetry.asked", "1");
  let posts = 0;
  const outcome = await flushTelemetryQueue({
    today: "2026-12-16",
    post: async () => { posts++; return true; },
  });
  eq(outcome, "off", "outcome");
  eq(posts, 0, "posts");
  eq(loadTelemetryQueue(), [], "queue stays empty");
});

await check("consented usage: yesterday payload sends once, marks sent, resets counters", async () => {
  store.clear();
  store.set("titer.telemetry.asked", "1"); // notice settled: flush may send
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  recordAnalysisRun("anova");
  const bodies: string[] = [];
  const post = async (_url: string, body: string) => { bodies.push(body); return true; };
  eq(await flushTelemetryQueue({ today: "2026-12-16", post }), "sent", "first flush");
  eq(bodies.length, 1, "one post");
  const payload = JSON.parse(bodies[0]!) as { day: string; usage?: { analysesRunByType?: Record<string, number> } };
  eq(payload.day, "2026-12-15", "payload is yesterday");
  eq(payload.usage?.analysesRunByType?.["anova"], 2, "count carried");
  eq(loadTelemetryLastSentDay(), "2026-12-15", "marked sent");
  eq(loadTelemetryQueue(), [], "queue drained");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "counters reset after send");
  eq(await flushTelemetryQueue({ today: "2026-12-16", post }), "idle", "second flush same day");
  eq(bodies.length, 1, "no resend");
});

await check("send failure queues the payload; counters transfer to it (no per-day recount)", async () => {
  store.clear();
  store.set("titer.telemetry.asked", "1"); // notice settled: flush may send
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  const post = async () => false;
  eq(await flushTelemetryQueue({ today: "2026-12-16", post }), "queued", "outcome");
  eq(loadTelemetryQueue().length, 1, "payload queued");
  eq(loadTelemetryLastSentDay(), null, "not marked sent");
  // Plane13 Lane F correction: counters transfer to the queued payload
  // at enqueue. Keeping them in the accumulator until send let each
  // offline launch build another daily payload from the same counts
  // (duplicate counting in aggregates). The queued payload now owns
  // the count; retrying sends it, it does not rebuild it.
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "counters drained into queued payload");
  eq(loadTelemetryQueue()[0]?.usage?.analysesRunByType?.["anova"], 1, "queued payload carries the count");
  // Next day: yesterday's queued payload is not rebuilt or duplicated.
  eq(await flushTelemetryQueue({ today: "2026-12-17", post }), "queued", "retry outcome");
  eq(loadTelemetryQueue().filter((p) => p.day === "2026-12-15").length, 1, "no duplicate day");
  eq(loadTelemetryQueue().length, 1, "no second payload from the same counters");
});

await check("unset + notice unsettled: collects but builds/posts nothing until settled", async () => {
  store.clear(); // never asked: usage resolves ON by default
  recordAnalysisRun("anova");
  eq(readUsageAccumulator().analysesRunByType["anova"], 1, "collector records while notice pending");
  let posts = 0;
  const post = async () => { posts++; return true; };
  eq(await flushTelemetryQueue({ today: "2026-12-16", post }), "idle", "unsettled flush outcome");
  eq(posts, 0, "nothing posted before the notice is answered");
  eq(loadTelemetryQueue(), [], "no payload built before the notice is answered");
  eq(readUsageAccumulator().analysesRunByType["anova"], 1, "counters wait on-device");
  // Answering keep-on settles the notice; the next flush sends.
  settleTelemetryNotice(true);
  eq(await flushTelemetryQueue({ today: "2026-12-16", post }), "sent", "settled flush sends");
  eq(posts, 1, "one post after settling");
  eq(loadTelemetryQueue(), [], "queue drained after settling");
});

process.stdout.write(`\n${pass} passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
