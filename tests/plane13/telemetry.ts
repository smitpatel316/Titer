// Plane 13 Lane F pins: telemetry end-to-end (opt-in queue -> ingest ->
// aggregate) against the in-repo reference validator/aggregator.
// Run: node --import tsx tests/plane13/telemetry.ts
//
// Adversarial matrix (brief Lane F):
//  1. Sample/preview payload == wire payload through queue -> send.
//  2. Consent-off purges queue + counters; nothing resurrects on re-opt-in.
//  3. Poisoned payloads vs reference validator: rejected or dropped,
//     never stored raw, never crash ingest.
//  4. Offline fail-silent: throwing/dead post = queued, one attempt,
//     queue bounded at 31.
//  5. Queue schema == wire schema == ingest accept schema (osMajor drift).
//  6. Live endpoint probed separately (≤2 synthetic POSTs, see PR body);
//     this pin never touches the network.
// Bug pins (FAIL on origin/main 6458ce43, PASS on lane head):
//  - cumulative usage counters duplicated across queued daily payloads
//    while offline (one copy per launch day, all sent eventually);
//  - osMajor: client allows 0..999, ingest 0..40 — a client-valid queued
//    payload is rejected at the send gate and wedges the queue head;
//  - handleIngest accepts duplicate JSON keys (JSON.parse last-wins),
//    contrary to the audit spec (findDuplicateJsonKeys must run first);
//  - ingest accepts flowJoUsedDays far beyond the physical 31-day bound
//    the client builder enforces, skewing aggregates.
import {
  buildSampleTelemetryPayload,
  buildTelemetryPayload,
  deleteTelemetryQueueItem,
  enqueueTelemetryPayload,
  loadTelemetryQueue,
  assertAllowlisted,
  TELEMETRY_QUEUE_KEY,
  type TelemetryPayload as ClientPayload,
} from "../../src/lib/telemetry-schema";
import {
  aggregatePayloads,
  handleIngest,
  RateLimiter,
  validateTelemetryPayload,
  type TelemetryPayload as WirePayload,
} from "../../src/lib/telemetry-ingest";
import { buildTelemetryPreview, setTelemetryConsent } from "../../src/lib/telemetry-consent";
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";
import { sendTelemetryPayload } from "../../src/lib/telemetry-send";
import { readUsageAccumulator, recordAnalysisRun } from "../../src/lib/telemetry-usage";
import { beginTelemetrySession, peekReliabilityState } from "../../src/lib/telemetry-reliability";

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
async function check(name: string, fn: () => Promise<void> | void): Promise<void> {
  store.clear();
  store.set("titer.telemetry.asked", "1"); // notice settled: flush may build/send (sweep 163)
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
function ok(cond: boolean, what: string): void {
  if (!cond) throw new Error(what);
}

const CTX = { day: "2026-12-15", platform: "macos" as const, arch: "arm64" as const, appVersion: "2.6.1", osMajor: 15 };
const validWire = (): WirePayload => ({
  v: 1, day: "2026-12-15", platform: "macos", arch: "arm64", appVersion: "2.6.1", osMajor: 15,
  usage: { analysesRunByType: { anova: 2 }, flowJoUsedDays: 1 },
});

// 1. Preview == wire, byte-for-byte through queue -> send.
await check("preview payload survives queue->send byte-identical", async () => {
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  recordAnalysisRun("anova");
  const preview = buildTelemetryPreview();
  eq(preview.source, "this-machine", "preview source");
  eq(enqueueTelemetryPayload(preview.payload), true, "preview enqueues");
  const queued = loadTelemetryQueue();
  eq(queued.length, 1, "one queued");
  const bodies: string[] = [];
  const outcome = await sendTelemetryPayload(queued[0]!, {
    post: async (_u: string, b: string) => { bodies.push(b); return true; },
    storage: { getItem: () => null, setItem: () => {} },
  });
  eq(outcome, "sent", "send outcome");
  eq(bodies[0], JSON.stringify(preview.payload), "wire bytes == preview bytes");
});

await check("sample payload passes queue gate and ingest gate, bounded size", () => {
  const sample = buildSampleTelemetryPayload();
  assertAllowlisted(sample);
  const r = validateTelemetryPayload(sample);
  ok(r.ok, `ingest accepts sample: ${r.ok ? "" : r.errors.join(";")}`);
  ok(JSON.stringify(sample).length <= 16_384, "sample within wire byte cap");
  const top = Object.keys(sample).sort();
  eq(top, ["appVersion", "arch", "day", "osMajor", "platform", "reliability", "usage", "v"], "top keys");
});

// 2. Consent-off purge; no resurrection on re-opt-in.
await check("consent-off purges queue and counters; re-opt-in sends only new counts", async () => {
  setTelemetryConsent("usage", true);
  setTelemetryConsent("reliability", true);
  recordAnalysisRun("anova");
  beginTelemetrySession(new Date(2026, 11, 15, 10, 0, 0));
  eq(await flushTelemetryQueue({ today: "2026-12-16", post: async () => false }), "queued", "offline queues");
  eq(loadTelemetryQueue().length, 1, "payload waiting");
  setTelemetryConsent("usage", false);
  setTelemetryConsent("reliability", false);
  eq(loadTelemetryQueue(), [], "queue purged on opt-out");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "usage counters discarded");
  eq(Object.keys(peekReliabilityState().days), [], "reliability rollups discarded");
  recordAnalysisRun("anova"); // collected while off: must not stick
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "off means off");
  setTelemetryConsent("usage", true);
  recordAnalysisRun("correlation");
  const bodies: string[] = [];
  eq(await flushTelemetryQueue({
    today: "2026-12-16",
    post: async (_u: string, b: string) => { bodies.push(b); return true; },
  }), "sent", "re-opt-in flush sends");
  const sent = JSON.parse(bodies[0]!) as { usage?: { analysesRunByType?: Record<string, number> } };
  eq(sent.usage?.analysesRunByType, { correlation: 1 }, "only post-opt-in counts, no resurrection");
});

// 3. BUG: offline launches must not duplicate cumulative usage per day.
await check("offline stretch: cumulative usage sent exactly once, not per queued day", async () => {
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  recordAnalysisRun("anova");
  const offline = async () => false;
  eq(await flushTelemetryQueue({ today: "2026-12-16", post: offline }), "queued", "day1 queues");
  eq(await flushTelemetryQueue({ today: "2026-12-17", post: offline }), "queued", "day2 queues");
  eq(loadTelemetryQueue().length, 1, "no second payload built from same counters");
  const bodies: string[] = [];
  await flushTelemetryQueue({
    today: "2026-12-18",
    post: async (_u: string, b: string) => { bodies.push(b); return true; },
  });
  let total = 0;
  for (const b of bodies) {
    const p = JSON.parse(b) as { usage?: { analysesRunByType?: Record<string, number> } };
    total += p.usage?.analysesRunByType?.["anova"] ?? 0;
  }
  eq(total, 2, "two recorded runs counted exactly twice in total, once each");
});

// 4. BUG: osMajor bounds must agree client(queue) vs ingest(wire).
await check("osMajor: builder output is ingest-acceptable (no 41..999 wedge)", () => {
  const built = buildTelemetryPayload(
    { usage: { analysesRunByType: { anova: 1 } } },
    { ...CTX, osMajor: 99 },
    { consent: { usage: true, reliability: false } },
  );
  ok(built !== null, "builder produced a payload");
  const r = validateTelemetryPayload(built);
  ok(r.ok, `builder payload rejected by ingest: ${r.ok ? "" : r.errors.join(";")} (osMajor=${built!.osMajor})`);
});

await check("osMajor: queue gate rejects what ingest rejects", () => {
  const p = { ...validWire(), osMajor: 41 } as unknown as ClientPayload;
  let threw = false;
  try { assertAllowlisted(p); } catch { threw = true; }
  ok(threw, "assertAllowlisted accepts osMajor 41 but ingest rejects it (queue!=wire schema)");
});

// 5. BUG: one poisoned queue head must not wedge later days forever.
await check("queue head failing the wire gate does not block later payloads", async () => {
  setTelemetryConsent("usage", true);
  const poison = { ...validWire(), day: "2026-12-14", osMajor: 99 };
  const good = { ...validWire(), day: "2026-12-15" };
  store.set(TELEMETRY_QUEUE_KEY, JSON.stringify({ v: 1, lastSentDay: null, payloads: [poison, good] }));
  const bodies: string[] = [];
  const outcome = await flushTelemetryQueue({
    today: "2026-12-16",
    post: async (_u: string, b: string) => { bodies.push(b); return true; },
  });
  eq(outcome, "sent", "flush outcome");
  eq(bodies.length, 1, "good payload posted despite poisoned head");
  eq((JSON.parse(bodies[0]!) as { day: string }).day, "2026-12-15", "good day sent");
});

// 6. Poison matrix vs reference ingest handler. Nothing throws, nothing
// partial is accepted, no identity/IP/UA-shaped field survives.
await check("ingest: oversized, malformed, poisoned all rejected without crash", () => {
  const rl = new RateLimiter({ capacity: 10_000 });
  const at = (bodyText: string) => handleIngest({ bodyText, rateKey: "k", nowMs: 0 }, rl);
  eq(at(" ".repeat(16_385)).code, "too-large", "oversized");
  eq(at("{nope").code, "invalid-json", "malformed json");
  eq(at("").code, "invalid-json", "empty body");
  eq(at(JSON.stringify({ ...validWire(), ip: "203.0.113.7" })).code, "invalid-payload", "ip field");
  eq(at(JSON.stringify({ ...validWire(), userAgent: "Mozilla/5.0" })).code, "invalid-payload", "ua field");
  eq(at(JSON.stringify({ ...validWire(), installId: "x" })).code, "invalid-payload", "install id");
  const nested = validWire(); (nested.usage as Record<string, unknown>)["projectName"] = "secret";
  eq(at(JSON.stringify(nested)).code, "invalid-payload", "nested unknown field");
  for (const bad of [-1, 1.5, 1_000_001, "3"]) {
    const p = validWire(); p.usage!.analysesRunByType = { anova: bad as never };
    eq(at(JSON.stringify(p)).code, "invalid-payload", `count ${JSON.stringify(bad)}`);
  }
  for (const v of [0, 2, "1"]) {
    eq(at(JSON.stringify({ ...validWire(), v })).code, "invalid-payload", `schema v=${JSON.stringify(v)}`);
  }
  eq(at(JSON.stringify({ ...validWire(), day: "2026-02-30" })).code, "invalid-payload", "impossible day");
  eq(at(JSON.stringify({ ...validWire(), day: "2026-12-15T10:00:00Z" })).code, "invalid-payload", "timestamp day");
  const good = at(JSON.stringify(validWire()));
  eq(good.code, "accepted", "benign accepted");
  eq(Object.keys(good.payload!).sort(), Object.keys(validWire()).sort(), "stored shape == sent shape");
});

await check("ingest: duplicate JSON keys rejected (no last-wins smuggling)", () => {
  const rl = new RateLimiter({ capacity: 100 });
  const raw = '{"v":1,"day":"2026-12-15","day":"2026-12-15","platform":"macos","arch":"arm64","appVersion":"2.6.1","osMajor":15,"usage":{"analysesRunByType":{"anova":1}}}';
  eq(handleIngest({ bodyText: raw, rateKey: "k", nowMs: 0 }, rl).code, "invalid-json", "duplicate day key");
  const rawSkew = '{"v":2,"v":1,"day":"2026-12-15","platform":"macos","arch":"arm64","appVersion":"2.6.1","osMajor":15,"usage":{"analysesRunByType":{"anova":1}}}';
  eq(handleIngest({ bodyText: rawSkew, rateKey: "k", nowMs: 0 }, rl).code, "invalid-json", "duplicate v key");
});

await check("ingest: flowJoUsedDays bounded by physical 31-day month", () => {
  eq(validateTelemetryPayload({ ...validWire(), usage: { flowJoUsedDays: 31 } }).ok, true, "31 accepted");
  eq(validateTelemetryPayload({ ...validWire(), usage: { flowJoUsedDays: 32 } }).ok, false, "32 rejected");
  eq(validateTelemetryPayload({ ...validWire(), usage: { flowJoUsedDays: 1_000_000 } }).ok, false, "huge rejected");
});

// 7. Offline fail-silent behaviour at the flush seam.
await check("offline: throwing post resolves queued, one attempt, no storm", async () => {
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  eq(await flushTelemetryQueue({ today: "2026-12-16", post: async () => false }), "queued", "seed queue");
  let attempts = 0;
  const outcome = await flushTelemetryQueue({
    today: "2026-12-17",
    post: async () => { attempts++; throw new Error("network down"); },
  });
  eq(outcome, "queued", "throwing post still queued, never rejects");
  eq(attempts, 1, "stops at first failure");
  eq(loadTelemetryQueue().length, 1, "payload retained, not marked sent");
});

await check("queue bounded at 31 payloads (newest kept)", () => {
  const dayAt = (offset: number) => {
    const dt = new Date(Date.UTC(2026, 9, 1 + offset));
    const p = (n: number) => String(n).padStart(2, "0");
    return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())}`;
  };
  for (let d = 0; d < 35; d++) {
    enqueueTelemetryPayload({ ...validWire(), day: dayAt(d) } as unknown as ClientPayload);
  }
  const q = loadTelemetryQueue();
  eq(q.length, 31, "cap");
  eq(q[0]!.day, dayAt(4), "oldest dropped first");
  eq(q[q.length - 1]!.day, dayAt(34), "newest kept");
});

// 8. Aggregate output fields stay inside the allowlist; installs suppressed.
await check("aggregate output fields ⊆ allowlist", () => {
  const cells = aggregatePayloads([validWire(), validWire()]);
  eq(cells.length, 1, "one cell");
  eq(cells[0]!.installs, 2, "installs counted");
  eq(cells[0]!.usage.analysesRunByType, { anova: 4 }, "counts summed");
  eq(cells[0]!.usage.flowJoUsedDays, 2, "flowJo summed");
  const usageKeys = Object.keys(cells[0]!.usage).sort();
  ok(usageKeys.every((k) => [
    "analysesRunByType", "graphsCreatedByType", "importsByFormat", "exportsByFormat",
    "tableSizeBuckets", "aiChatDaysByProviderClass", "mcpDistinctToolsBucket",
    "pluginsEnabledBucket", "flowJoUsedDays",
  ].includes(k)), `aggregate usage keys outside allowlist: ${usageKeys.join(",")}`);
});

// 9. CodeRabbit #231 N1/N2: enqueue reports persistence failure (so the
//    accumulator keeps its counts), and per-item delete is by day.
await check("enqueue returns false when the queue write fails", () => {
  const payload = { ...validWire(), day: "2026-10-05" } as unknown as ClientPayload;
  const real = globalThis.localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: real.getItem.bind(real),
      setItem: () => { throw new Error("quota"); },
      removeItem: real.removeItem.bind(real),
    },
  });
  try {
    eq(enqueueTelemetryPayload(payload), false, "failed write is not success");
  } finally {
    Object.assign(globalThis, { localStorage: real });
  }
  eq(loadTelemetryQueue().length, 0, "nothing queued");
});

await check("delete by day removes that day even after the queue shifts", () => {
  enqueueTelemetryPayload({ ...validWire(), day: "2026-10-01" } as unknown as ClientPayload);
  enqueueTelemetryPayload({ ...validWire(), day: "2026-10-02" } as unknown as ClientPayload);
  deleteTelemetryQueueItem("2026-10-01");
  deleteTelemetryQueueItem("2026-10-01");
  const q = loadTelemetryQueue();
  eq(q.length, 1, "one left");
  eq(q[0]!.day, "2026-10-02", "usage day survives a stale delete");
});

process.stdout.write(`\n${pass} passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
