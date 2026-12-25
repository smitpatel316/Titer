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
import { clearTelemetrySessionOverride } from "../../src/lib/telemetry-consent-state";
import * as schema from "../../src/lib/telemetry-schema";
import { loadTelemetryUsage as loadUsagePref, saveTelemetryUsage as saveUsagePref } from "../../src/lib/preferences";
import { loadTelemetryReliabilityConsent, saveTelemetryReliabilityConsent } from "../../src/lib/telemetry-reliability";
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

/** Replace localStorage with one whose setItem throws for the
 *  given keys (reads/removes still work over the shared store).
 *  Returns the restore function. */
function throwingSetItem(keys: string[]): () => void {
  const real = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (keys.includes(k)) throw new Error("quota");
        store.set(k, v);
      },
      removeItem: (k: string) => void store.delete(k),
    },
  });
  return () => Object.assign(globalThis, { localStorage: real });
}

await check("alternate consent writers: throwing setItem still reads OFF, other category untouched", () => {
  // Sweep 163: the schema/preferences/reliability writers used a
  // bare setItem("0"); on a never-asked install a throw left the
  // key absent, which resolves ON — the opt-out inverted. All
  // writers now go through the verified writer + session override.
  store.clear();
  let restore = throwingSetItem(["titer.telemetry-usage", "titer.telemetry-reliability"]);
  try {
    schema.saveTelemetryConsent({ usage: false });
    eq(consent.loadTelemetryUsage(), false, "schema writer opt-out reads off despite throw");
    eq(consent.loadTelemetryReliability(), true, "other category not flipped");
    eq(consent.shouldAskTelemetry(), true, "notice not suppressed by the fallback");
  } finally {
    restore();
  }
  consent.setTelemetryConsent("usage", true); // verified write clears the override
  store.clear();
  restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    saveUsagePref(false);
    eq(loadUsagePref(), false, "preferences writer opt-out reads off despite throw");
  } finally {
    restore();
  }
  consent.setTelemetryConsent("usage", true);
  store.clear();
  restore = throwingSetItem(["titer.telemetry-reliability"]);
  try {
    saveTelemetryReliabilityConsent(false);
    eq(loadTelemetryReliabilityConsent(), false, "reliability writer opt-out reads off despite throw");
    eq(consent.loadTelemetryUsage(), true, "usage not flipped");
  } finally {
    restore();
  }
  consent.setTelemetryConsent("reliability", true);
  store.clear();
});

await check("saveTelemetryConsent with an undefined category writes nothing for it", () => {
  store.clear();
  schema.saveTelemetryConsent({ usage: undefined });
  eq(store.has("titer.telemetry-usage"), false, "undefined usage not written as 0");
  eq(consent.loadTelemetryUsage(), true, "usage still resolves by default");
  schema.saveTelemetryConsent({ reliability: false });
  eq(store.get("titer.telemetry-reliability"), "0", "boolean category still written");
  eq(store.has("titer.telemetry-usage"), false, "absent category untouched");
  store.clear();
});

await check("keep-on whose category writes fail leaves the notice unsettled", () => {
  // Sweep 163: previously the marker could succeed while the "1"
  // writes failed, leaving unset categories resolving OFF forever
  // — the opposite of keep-on.
  store.clear();
  const restore = throwingSetItem(["titer.telemetry-usage", "titer.telemetry-reliability"]);
  try {
    eq(consent.settleTelemetryNotice(true), false, "settle reports failure");
    eq(store.has("titer.telemetry.asked"), false, "marker not written");
    eq(consent.shouldAskTelemetry(), true, "notice shows again next launch");
    allReaders(true, true, "keep-on still reads on this run");
  } finally {
    restore();
  }
  // Persistence recovered: settling now materializes and marks.
  eq(consent.settleTelemetryNotice(true), true, "settle succeeds once writes land");
  eq(consent.shouldAskTelemetry(), false, "notice settled");
  allReaders(true, true, "after recovered keep-on");
  store.clear();
});

await check("turn-off whose write fails leaves notice unsettled and flips nothing else", () => {
  store.clear();
  let restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    eq(consent.settleTelemetryNotice(false), false, "settle reports failure");
    eq(store.has("titer.telemetry.asked"), false, "marker not written as a fallback");
    eq(consent.shouldAskTelemetry(), true, "notice not suppressed");
    allReaders(false, false, "turn-off reads off this run");
  } finally {
    restore();
  }
  consent.setTelemetryConsent("usage", true); // clear the session override
  consent.setTelemetryConsent("reliability", true);
  store.clear();
  // A single-category opt-out that cannot persist must not settle
  // the marker either (that flipped the other category off).
  restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    consent.setTelemetryConsent("usage", false);
    eq(consent.loadTelemetryUsage(), false, "opt-out reads off");
    eq(consent.loadTelemetryReliability(), true, "other category stays on");
    eq(consent.shouldAskTelemetry(), true, "notice still pending");
  } finally {
    restore();
  }
  consent.setTelemetryConsent("usage", true);
  store.clear();
});

await check("keep-on with an explicit off and a throwing setItem keeps the off persisted", () => {
  // Sweep 167: usage already holds an explicit "0"; keep-on
  // re-writes that same "0", setItem throws, and the OFF retry's
  // remove deleted the explicit off — unset + never-asked then
  // resolved ON. An already-equal persisted value is verified
  // as-is, so the settle persists and the off stands.
  store.clear();
  store.set("titer.telemetry-usage", "0");
  const restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    eq(consent.settleTelemetryNotice(true), true, "settle persists despite the throwing re-write");
    eq(store.get("titer.telemetry-usage"), "0", "explicit off stays persisted");
    eq(store.get("titer.telemetry.asked"), "1", "marker settled");
    allReaders(false, true, "keep-on with prior explicit off, throwing setItem");
  } finally {
    restore();
  }
  store.clear();
});

await check("keep-on with usage already on and a throwing setItem settles with the marker", () => {
  // Sweep 167 companion: an already-persisted "1" is verified
  // as-is too — a throwing re-write must not leave the notice
  // unsettled (or the marker unwritten) over a choice already
  // on disk.
  store.clear();
  store.set("titer.telemetry-usage", "1");
  const restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    eq(consent.settleTelemetryNotice(true), true, "settle persists despite the throwing re-write");
    eq(store.get("titer.telemetry-usage"), "1", "explicit on stays persisted");
    eq(store.get("titer.telemetry.asked"), "1", "marker settled");
    allReaders(true, true, "keep-on with prior explicit on, throwing setItem");
  } finally {
    restore();
  }
  store.clear();
});

await check("sweep170: turn-off under throwing storage survives storage recovering absent", () => {
  // The override is recorded while reads throw (rawAtFailure
  // undefined); storage then recovers with the key absent (null).
  // That is not a persisted choice moving underneath — the
  // session off must stand, not resolve back ON (never-asked).
  store.clear();
  const real = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: () => { throw new Error("denied"); },
      setItem: () => { throw new Error("denied"); },
      removeItem: () => { throw new Error("denied"); },
    },
  });
  try {
    consent.saveTelemetryUsage(false);
  } finally {
    Object.assign(globalThis, { localStorage: real });
  }
  eq(store.get("titer.telemetry-usage"), undefined, "nothing persisted");
  eq(consent.loadTelemetryUsage(), false, "session off survives recovery to absent");
  // A persisted choice from another window still wins over it.
  store.set("titer.telemetry-usage", "1");
  eq(consent.loadTelemetryUsage(), true, "persisted on wins over the override");
  store.clear();
});

await check("sweep170: whole-storage clear elsewhere does not drop a session turn-off", () => {
  store.clear();
  const restore = throwingSetItem(["titer.telemetry-usage"]);
  try {
    consent.saveTelemetryUsage(false);
    eq(consent.loadTelemetryUsage(), false, "session off held");
    // Another window clears storage: the storage event key is
    // null. The override is the only record of this choice.
    clearTelemetrySessionOverride(null);
    eq(consent.loadTelemetryUsage(), false, "session off survives a whole-storage clear");
  } finally {
    restore();
  }
  store.clear();
  // Reset the override for any later reader: a verified write clears it.
  consent.saveTelemetryUsage(true);
  store.clear();
});

await check("sweep171: whole-storage clear does not defeat a turn-off recorded over a persisted on", () => {
  // Persisted explicit "1"; the turn-off write throws (set and
  // remove), so the off is held as a session override recorded
  // against raw "1". Another window then clears storage: the raw
  // value becomes absent. That move is the clear, not a persisted
  // choice winning — the session off must still read OFF, not
  // resolve back ON under the never-asked default.
  store.clear();
  store.set("titer.telemetry-usage", "1");
  const real = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        if (k === "titer.telemetry-usage") throw new Error("quota");
        store.set(k, v);
      },
      removeItem: (k: string) => {
        if (k === "titer.telemetry-usage") throw new Error("quota");
        store.delete(k);
      },
    },
  });
  try {
    consent.saveTelemetryUsage(false);
    eq(store.get("titer.telemetry-usage"), "1", "persisted on untouched by the throwing write");
    eq(consent.loadTelemetryUsage(), false, "session off held over the persisted on");
    // The other window's clear lands, then its storage event.
    store.clear();
    clearTelemetrySessionOverride(null);
    eq(consent.loadTelemetryUsage(), false, "session off survives the clear");
  } finally {
    Object.assign(globalThis, { localStorage: real });
  }
  store.clear();
  // Reset the override for any later reader: a verified write clears it.
  consent.saveTelemetryUsage(true);
  store.clear();
});

process.stdout.write(`\n${pass} passed, ${failures.length} failed\n`);
if (failures.length > 0) process.exit(1);
