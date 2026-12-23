// Default-on telemetry migration pins (Smit Dec 22 2026; standalone:
// node --import tsx tests/plane10/telemetry-default-on.ts).
// Contract: telemetry is ON by default only for never-asked installs
// (new installs, or upgrades from before the first-run ask existed).
// Every recorded choice stands: an explicit "0" stays off, and a
// decline under the old opt-in ask (ask settled, category key absent)
// stays off — defaults never silently flip a choice. All four consent
// readers (consent UI, preferences/collector, schema, reliability)
// resolve identically, settling the first-run notice materializes the
// choice, and toggling off stops collection and sends at once.
import * as consent from "../../src/lib/telemetry-consent";
import * as schema from "../../src/lib/telemetry-schema";
import { loadTelemetryUsage as loadUsagePref } from "../../src/lib/preferences";
import { loadTelemetryReliabilityConsent } from "../../src/lib/telemetry-reliability";
import { recordAnalysisRun, readUsageAccumulator } from "../../src/lib/telemetry-usage";
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";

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
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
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
/** Every reader must agree — collecting under one rule and sending
 *  under another is the drift this migration must not introduce. */
function allReaders(usage: boolean, reliability: boolean, what: string): void {
  eq(consent.loadTelemetryConsent(), { usage, reliability }, `${what} (consent UI)`);
  eq(schema.loadTelemetryConsent(), { usage, reliability }, `${what} (schema)`);
  eq(loadUsagePref(), usage, `${what} (preferences/collector)`);
  eq(loadTelemetryReliabilityConsent(), reliability, `${what} (reliability collector)`);
}

await check("fresh install: both categories default ON, notice pending, collectors record", () => {
  store.clear();
  allReaders(true, true, "fresh install");
  eq(consent.shouldAskTelemetry(), true, "first-run notice pending");
  recordAnalysisRun("anova");
  eq(readUsageAccumulator().analysesRunByType["anova"], 1, "usage collector records under the default");
});

await check("unset migration: pre-ask upgrade (no keys at all) defaults ON with notice", () => {
  store.clear();
  store.set("titer.theme", "dark"); // an old install's unrelated prefs
  allReaders(true, true, "pre-ask upgrade");
  eq(consent.shouldAskTelemetry(), true, "notice shows on the upgrading run");
});

await check("declined under the old ask stays OFF forever, no notice", () => {
  store.clear();
  store.set("titer.telemetry.asked", "1"); // "Not now": category keys absent
  allReaders(false, false, "prior decline");
  eq(consent.shouldAskTelemetry(), false, "no notice for a settled decline");
  recordAnalysisRun("anova");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "nothing collected after a decline");
});

await check("enabled only one kind under the old ask: the other stays OFF", () => {
  store.clear();
  store.set("titer.telemetry.asked", "1");
  store.set("titer.telemetry-usage", "1");
  allReaders(true, false, "usage-only opt-in");
  store.clear();
  store.set("titer.telemetry.asked", "1");
  store.set("titer.telemetry-reliability", "1");
  allReaders(false, true, "reliability-only opt-in");
});

await check("explicit off stays OFF even before the notice is settled", () => {
  store.clear();
  store.set("titer.telemetry-usage", "0");
  store.set("titer.telemetry-reliability", "0");
  allReaders(false, false, "explicit off, notice unsettled");
});

await check("keep-on settles the notice and materializes explicit 1s", () => {
  store.clear();
  consent.settleTelemetryNotice(true);
  eq(store.get("titer.telemetry-usage"), "1", "usage materialized");
  eq(store.get("titer.telemetry-reliability"), "1", "reliability materialized");
  eq(consent.shouldAskTelemetry(), false, "notice settled");
  allReaders(true, true, "after keep-on");
});

await check("keep-on never flips a category already turned off explicitly", () => {
  store.clear();
  consent.setTelemetryConsent("usage", false); // off in Preferences before answering
  consent.settleTelemetryNotice(true);
  eq(store.get("titer.telemetry-usage"), "0", "explicit off untouched by keep-on");
  allReaders(false, true, "keep-on with prior explicit off");
});

await check("turn-off at the notice writes explicit 0s and purges queued data", () => {
  store.clear();
  recordAnalysisRun("anova");
  const payload = schema.buildTelemetryPayload(
    { usage: { flowJoUsedDays: 1 }, reliability: { sessionsStarted: 1 } },
    { day: "2026-12-21", platform: "macos", arch: "arm64", appVersion: "2.15.17", osMajor: 15 },
    { consent: { usage: true, reliability: true } },
  )!;
  eq(schema.enqueueTelemetryPayload(payload), true, "queued before turn-off");
  consent.settleTelemetryNotice(false);
  eq(store.get("titer.telemetry-usage"), "0", "usage explicit off");
  eq(store.get("titer.telemetry-reliability"), "0", "reliability explicit off");
  eq(schema.loadTelemetryQueue(), [], "queued payloads purged");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "counters purged");
  allReaders(false, false, "after notice turn-off");
  eq(consent.shouldAskTelemetry(), false, "notice settled");
});

await check("toggle off after default-on stops collection and sends at once", async () => {
  store.clear();
  consent.settleTelemetryNotice(true);
  recordAnalysisRun("anova");
  consent.setTelemetryConsent("usage", false);
  consent.setTelemetryConsent("reliability", false);
  recordAnalysisRun("anova");
  eq(readUsageAccumulator().analysesRunByType["anova"], undefined, "no collection after toggle off");
  let posts = 0;
  const outcome = await flushTelemetryQueue({
    today: "2026-12-22",
    post: async () => {
      posts++;
      return true;
    },
  });
  eq(outcome, "off", "flush reports off");
  eq(posts, 0, "nothing sent after toggle off");
});

await check("corrupt stored values: unset semantics, never a silent flip of a decline", () => {
  store.clear();
  store.set("titer.telemetry-usage", "yes");
  eq(consent.loadTelemetryUsage(), true, "corrupt + never asked resolves as unset (default on)");
  store.set("titer.telemetry.asked", "1");
  eq(consent.loadTelemetryUsage(), false, "corrupt + settled ask resolves off");
});

await check("broken storage reads OFF (safe direction)", () => {
  const real = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    },
  });
  try {
    allReaders(false, false, "throwing storage");
  } finally {
    Object.assign(globalThis, { localStorage: real });
  }
});

process.stdout.write(`\n${pass} passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
