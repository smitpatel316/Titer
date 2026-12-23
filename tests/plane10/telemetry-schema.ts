/// <reference types="node" />
// Plane 10 Lane A pins, standalone: `node --import tsx tests/plane10/telemetry-schema.ts`.
// New on main (base c122cf5d, where these fail — the module does not exist):
// the canonical telemetry v1 schema (src/lib/telemetry-schema.ts) — the
// allowlist builder, the strict assertAllowlisted gate, consent defaults,
// and the one-key localStorage queue. The privacy pins inject poisoned
// inputs (extra keys, free-text names/paths, non-enum strings, NaN/negative/
// huge counts) at every seam and prove none of it reaches a payload: the
// builder coerces-and-drops per the rule stated in the module, and the
// validator rejects outright. Synthetic values only — no real user data.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  ANALYSIS_TYPE_VALUES,
  GRAPH_TYPE_VALUES,
  MAX_COUNT,
  SAMPLE_TELEMETRY_PAYLOAD,
  TELEMETRY_QUEUE_KEY,
  assertAllowlisted,
  buildSampleTelemetryPayload,
  buildTelemetryPayload,
  clearTelemetryQueue,
  enqueueTelemetryPayload,
  isValidTelemetryDay,
  loadTelemetryConsent,
  loadTelemetryQueue,
  loadTelemetryQueueState,
  mcpDistinctToolsBucketFor,
  pluginsEnabledBucketFor,
  providerClassForProviderId,
  saveTelemetryConsent,
  tableSizeBucketForRows,
  timeBucketForMs,
  type TelemetryConsent,
  type TelemetryContext,
  type TelemetryPayload,
} from "../../src/lib/telemetry-schema";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};

// In-memory localStorage, installed before any helper runs (the module
// reads storage only inside its functions, never at import time).
const backing = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => (backing.has(k) ? backing.get(k)! : null),
  setItem: (k: string, v: string) => void backing.set(k, String(v)),
  removeItem: (k: string) => void backing.delete(k),
};
const resetStorage = () => {
  backing.clear();
};

const CTX: TelemetryContext = {
  day: "2026-01-15",
  platform: "macos",
  arch: "arm64",
  appVersion: "2.4.0",
  osMajor: 15,
};
const BOTH: TelemetryConsent = { usage: true, reliability: true };

const fullRollups = () => ({
  usage: {
    analysesRunByType: { anova: 3, "shapiro-wilk": 1 },
    graphsCreatedByType: { "xy-scatter": 2, bar: 0 } as Record<string, number>,
    importsByFormat: { csv: 4, prism: 1 },
    exportsByFormat: { xlsx: 2 },
    tableSizeBuckets: { lt100: 5, b1k_10k: 2 },
    aiChatDaysByProviderClass: { anthropic: 1 },
    mcpDistinctToolsBucket: "1-5",
    pluginsEnabledBucket: "2-5",
    flowJoUsedDays: 1,
  },
  reliability: {
    sessionsStarted: 2,
    cleanExits: 1,
    crashes: 1,
    errorClasses: { "uncaught-exception": 2, "rust-panic": 1 },
    coldStartBucket: { lt1s: 1, "1_2s": 1 },
    largeOpenBuckets: { b10k_100k: { "2_5s": 1 } },
    updateStages: { check: { ok: 1, fail: 0 }, download: { ok: 0, fail: 1 } },
    refusedLaunches: 0,
  },
});

const keys = (v: object) => Object.keys(v).sort();

check("builder emits exactly the allowlisted keys at every level (sparse: zeros pruned)", () => {
  resetStorage();
  const payload = buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH });
  ok(payload !== null, "full rollups build a payload");
  deepStrictEqual(keys(payload!), ["appVersion", "arch", "day", "osMajor", "platform", "reliability", "usage", "v"]);
  deepStrictEqual(keys(payload!.usage!), [
    "aiChatDaysByProviderClass",
    "analysesRunByType",
    "exportsByFormat",
    "flowJoUsedDays",
    "graphsCreatedByType",
    "importsByFormat",
    "mcpDistinctToolsBucket",
    "pluginsEnabledBucket",
    "tableSizeBuckets",
  ]);
  // The zero graph count and the zero refusedLaunches are pruned.
  deepStrictEqual(payload!.usage!.graphsCreatedByType, { "xy-scatter": 2 });
  deepStrictEqual(keys(payload!.reliability!), [
    "cleanExits",
    "coldStartBucket",
    "crashes",
    "errorClasses",
    "largeOpenBuckets",
    "sessionsStarted",
    "updateStages",
  ]);
  deepStrictEqual(payload!.reliability!.updateStages, {
    check: { ok: 1, fail: 0 },
    download: { ok: 0, fail: 1 },
  });
  strictEqual(payload!.v, 1);
  assertAllowlisted(payload);
});

check("consent absent defaults OFF: no consent, or a category off, builds nothing for it", () => {
  resetStorage();
  strictEqual(buildTelemetryPayload(fullRollups(), CTX), null, "no opts at all");
  strictEqual(buildTelemetryPayload(fullRollups(), CTX, {}), null, "opts without consent");
  strictEqual(buildTelemetryPayload(fullRollups(), CTX, { consent: { usage: false, reliability: false } }), null);
  const usageOnly = buildTelemetryPayload(fullRollups(), CTX, { consent: { usage: true, reliability: false } });
  ok(usageOnly !== null && "usage" in usageOnly && !("reliability" in usageOnly), "usage-only consent");
  const relOnly = buildTelemetryPayload(fullRollups(), CTX, { consent: { usage: false, reliability: true } });
  ok(relOnly !== null && "reliability" in relOnly && !("usage" in relOnly), "reliability-only consent");
  assertAllowlisted(usageOnly);
  assertAllowlisted(relOnly);
});

check("already-sent day and empty rollups build null", () => {
  resetStorage();
  strictEqual(buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH, lastSentDay: CTX.day }), null);
  ok(buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH, lastSentDay: "2026-01-14" }) !== null);
  strictEqual(buildTelemetryPayload({}, CTX, { consent: BOTH }), null, "no rollups");
  strictEqual(buildTelemetryPayload({ usage: {} }, CTX, { consent: BOTH }), null, "empty usage");
  strictEqual(
    buildTelemetryPayload({ usage: { importsByFormat: { csv: 0 } } }, CTX, { consent: BOTH }),
    null,
    "all-zero usage prunes to nothing",
  );
});

check("poisoned keys at every level are dropped, never copied (names/paths/free text)", () => {
  resetStorage();
  const poison = {
    usage: {
      evilTopKey: 1,
      analysesRunByType: { anova: 3, "../../etc/passwd": 7, "not-a-real-analysis": 9 },
      graphsCreatedByType: { "xy-scatter": 2, "My Thesis Graph on Mice": 4 },
      importsByFormat: { csv: 4, "/Users/smitpatel/secret-data.csv": 5, "notes on mice.csv": 3 },
      exportsByFormat: { xlsx: 1 },
      nested: { deep: "leak" },
    },
    reliability: {
      errorClasses: { "uncaught-exception": 2, "/Users/smitpatel/x": 1, "some free-text error": 5 },
      coldStartBucket: { lt1s: 1, whenever: 9 },
      largeOpenBuckets: { b1k_10k: { "5_10s": 1, instant: 3 }, "huge/path": { lt1s: 2 } },
      updateStages: { check: { ok: 1, fail: 0 }, teleport: { ok: 9, fail: 9 } },
    },
    userId: "00000000-0000-0000-0000-000000000001",
    email: "someone@example.com",
  } as unknown as Parameters<typeof buildTelemetryPayload>[0];
  const payload = buildTelemetryPayload(poison, CTX, { consent: BOTH });
  ok(payload !== null);
  const json = JSON.stringify(payload);
  for (const needle of [
    "evilTopKey",
    "passwd",
    "not-a-real-analysis",
    "My Thesis Graph",
    "/Users/smitpatel",
    "notes on mice",
    "some free-text",
    "whenever",
    "huge/path",
    "teleport",
    "userId",
    "someone@example.com",
    "leak",
  ]) {
    ok(!json.includes(needle), `payload must not contain ${JSON.stringify(needle)}`);
  }
  deepStrictEqual(payload!.usage!.analysesRunByType, { anova: 3 });
  deepStrictEqual(payload!.usage!.importsByFormat, { csv: 4 });
  deepStrictEqual(payload!.reliability!.errorClasses, { "uncaught-exception": 2 });
  deepStrictEqual(payload!.reliability!.largeOpenBuckets, { b1k_10k: { "5_10s": 1 } });
  deepStrictEqual(Object.keys(payload!.reliability!.updateStages!), ["check"]);
  assertAllowlisted(payload);
});

check("poisoned counts are coerced per the stated rule: floor, clamp, or drop", () => {
  resetStorage();
  const payload = buildTelemetryPayload(
    {
      usage: {
        importsByFormat: {
          csv: 1.9,
          xlsx: Number.NaN,
          pzfx: -5,
          prism: Number.POSITIVE_INFINITY,
          hlx: "3",
          pzf: null,
          other: 5_000_000,
        },
        flowJoUsedDays: 400,
      },
      reliability: { sessionsStarted: 2.7 },
    } as unknown as Parameters<typeof buildTelemetryPayload>[0],
    CTX,
    { consent: BOTH },
  );
  ok(payload !== null);
  // 1.9 floors to 1; NaN/negative/Infinity/string/null drop; huge clamps.
  deepStrictEqual(payload!.usage!.importsByFormat, { csv: 1, other: MAX_COUNT });
  strictEqual(payload!.usage!.flowJoUsedDays, 31, "flowJoUsedDays clamps to days in a month");
  const fractional = buildTelemetryPayload(
    { usage: { flowJoUsedDays: 0.5, importsByFormat: { csv: 1 } } },
    CTX,
    { consent: BOTH },
  );
  strictEqual(fractional!.usage!.flowJoUsedDays, undefined, "fractional flowJoUsedDays floors to 0 and drops");
  assertAllowlisted(fractional);
  strictEqual(payload!.reliability!.sessionsStarted, 2);
  assertAllowlisted(payload);
});

check("day granularity is enforced by rejection; appVersion normalizes to x.y.z; osMajor coerces to null", () => {
  resetStorage();
  const one = { usage: { importsByFormat: { csv: 1 } } };
  for (const badDay of ["2026-01-15T12:30:00Z", "2026-01-15 12:30", "2026-02-30", "2026-13-01", "2026-1-15", "15-01-2026"]) {
    strictEqual(buildTelemetryPayload(one, { ...CTX, day: badDay }, { consent: BOTH }), null, badDay);
    strictEqual(isValidTelemetryDay(badDay), false, badDay);
  }
  strictEqual(isValidTelemetryDay("2026-01-15"), true);
  strictEqual(isValidTelemetryDay("2024-02-29"), true, "leap day is a real date");
  strictEqual(isValidTelemetryDay("2025-02-29"), false, "2025 is not a leap year");

  strictEqual(buildTelemetryPayload(one, { ...CTX, appVersion: "v2.4.0" }, { consent: BOTH })!.appVersion, "2.4.0");
  strictEqual(buildTelemetryPayload(one, { ...CTX, appVersion: "2.4" }, { consent: BOTH })!.appVersion, "2.4.0");
  strictEqual(
    buildTelemetryPayload(one, { ...CTX, appVersion: "2.4.0-rc.1+build.5" }, { consent: BOTH })!.appVersion,
    "2.4.0",
  );
  strictEqual(buildTelemetryPayload(one, { ...CTX, appVersion: "not-a-version" }, { consent: BOTH }), null);
  strictEqual(buildTelemetryPayload(one, { ...CTX, appVersion: "" }, { consent: BOTH }), null);

  strictEqual(buildTelemetryPayload(one, { ...CTX, osMajor: 15 }, { consent: BOTH })!.osMajor, 15);
  for (const badOs of [15.5, -1, 1000] as const) {
    strictEqual(
      buildTelemetryPayload(one, { ...CTX, osMajor: badOs }, { consent: BOTH })!.osMajor,
      null,
      String(badOs),
    );
  }
  strictEqual(
    buildTelemetryPayload(one, { ...CTX, osMajor: "15" as unknown as number }, { consent: BOTH })!.osMajor,
    null,
  );
});

check("non-enum platform/arch refuse the build; extra ctx fields never appear", () => {
  resetStorage();
  const one = { usage: { importsByFormat: { csv: 1 } } };
  strictEqual(buildTelemetryPayload(one, { ...CTX, platform: "plan9" as never }, { consent: BOTH }), null);
  strictEqual(buildTelemetryPayload(one, { ...CTX, arch: "sparc" as never }, { consent: BOTH }), null);
  const poisonedCtx = {
    ...CTX,
    userId: "abc",
    deviceId: "xyz",
    email: "a@b.c",
  } as unknown as TelemetryContext;
  const payload = buildTelemetryPayload(one, poisonedCtx, { consent: BOTH });
  ok(payload !== null);
  deepStrictEqual(keys(payload!), ["appVersion", "arch", "day", "osMajor", "platform", "usage", "v"]);
  const json = JSON.stringify(payload);
  ok(!json.includes("abc") && !json.includes("xyz") && !json.includes("a@b.c"), "no ctx poison leaks");
});

check("builder never throws on junk shapes", () => {
  resetStorage();
  const junk = [
    null,
    undefined,
    42,
    "rollups",
    [],
    { usage: "x" },
    { usage: { importsByFormat: [] } },
    { usage: { importsByFormat: { csv: {} } } },
    { reliability: { updateStages: { check: "ok" } } },
    { reliability: { largeOpenBuckets: { lt100: 5 } } },
  ] as unknown as Parameters<typeof buildTelemetryPayload>[0][];
  for (const j of junk) {
    // A throw here fails the check by name; null or a sanitized payload is fine.
    const out = buildTelemetryPayload(j, CTX, { consent: BOTH });
    if (out !== null) assertAllowlisted(out);
  }
  strictEqual(buildTelemetryPayload(null as never, CTX, { consent: BOTH }), null);
  strictEqual(buildTelemetryPayload({ usage: { importsByFormat: { csv: 1 } } }, null as never, { consent: BOTH }), null);
});

check("assertAllowlisted rejects every deviation and never echoes poisoned values in its messages", () => {
  resetStorage();
  const good = buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH })!;
  assertAllowlisted(good);
  const rejects = (label: string, mutate: (p: Record<string, unknown>) => void) => {
    const copy = JSON.parse(JSON.stringify(good)) as Record<string, unknown>;
    mutate(copy);
    let message = "";
    try {
      assertAllowlisted(copy);
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    ok(message !== "", `${label}: must throw`);
    return message;
  };
  rejects("extra root key", (p) => void (p.evilKey = 1));
  rejects("wrong v", (p) => void (p.v = 2));
  rejects("missing day", (p) => void delete p.day);
  rejects("timestamp day", (p) => void (p.day = "2026-01-15T12:00:00Z"));
  rejects("bad platform", (p) => void (p.platform = "plan9"));
  rejects("prerelease appVersion", (p) => void (p.appVersion = "2.4.0-rc.1"));
  rejects("float osMajor", (p) => void (p.osMajor = 15.5));
  rejects("zero count in map", (p) => void (((p.usage as Record<string, unknown>).importsByFormat as Record<string, unknown>).csv = 0));
  rejects("negative count", (p) => void (((p.usage as Record<string, unknown>).importsByFormat as Record<string, unknown>).csv = -1));
  rejects("float count", (p) => void (((p.usage as Record<string, unknown>).importsByFormat as Record<string, unknown>).csv = 1.5));
  rejects("huge count", (p) => void (((p.usage as Record<string, unknown>).importsByFormat as Record<string, unknown>).csv = MAX_COUNT + 1));
  rejects("array instead of map", (p) => void (((p.usage as Record<string, unknown>).importsByFormat) = [1, 2]));
  rejects("empty usage", (p) => void (p.usage = {}));
  rejects("neither category", (p) => {
    delete p.usage;
    delete p.reliability;
  });
  rejects("unknown mcp bucket", (p) => void (((p.usage as Record<string, unknown>).mcpDistinctToolsBucket) = "lots"));
  rejects("update stage extra key", (p) =>
    void ((((p.reliability as Record<string, unknown>).updateStages as Record<string, Record<string, unknown>>).check).evil = 1),
  );
  rejects("update stage missing fail", (p) =>
    void delete (((p.reliability as Record<string, unknown>).updateStages as Record<string, Record<string, unknown>>).check).fail,
  );
  const msg = rejects("unknown nested key", (p) =>
    void ((((p.usage as Record<string, unknown>).importsByFormat as Record<string, unknown>)["/Users/smitpatel/secret.csv"]) = 3),
  );
  ok(!msg.includes("/Users/smitpatel") && !msg.includes("secret.csv"), "validator messages stay structural");
  // Non-objects reject too.
  for (const junk of [null, 42, "payload", []] as unknown[]) {
    let threw = false;
    try {
      assertAllowlisted(junk);
    } catch {
      threw = true;
    }
    ok(threw, `assertAllowlisted(${JSON.stringify(junk)}) must throw`);
  }
});

check("union value lists stay in sync with the 64 analysis types and 69 graph types", () => {
  strictEqual(ANALYSIS_TYPE_VALUES.length, 64);
  strictEqual(new Set(ANALYSIS_TYPE_VALUES).size, 64, "no duplicate analysis types");
  strictEqual(ANALYSIS_TYPE_VALUES[0], "descriptive-statistics");
  strictEqual(ANALYSIS_TYPE_VALUES[63], "plot-function");
  strictEqual(GRAPH_TYPE_VALUES.length, 69);
  strictEqual(new Set(GRAPH_TYPE_VALUES).size, 69, "no duplicate graph types");
  strictEqual(GRAPH_TYPE_VALUES[0], "individual");
  strictEqual(GRAPH_TYPE_VALUES[53], "radar");
  strictEqual(GRAPH_TYPE_VALUES[54], "venn");
  strictEqual(GRAPH_TYPE_VALUES[55], "upset");
  strictEqual(GRAPH_TYPE_VALUES[68], "flow-histogram");
});

check("bucket helpers hit their boundaries; provider classes map the shipped provider ids", () => {
  const sizes: Array<[number, string]> = [
    [0, "lt100"], [99, "lt100"], [100, "b100_1k"], [999, "b100_1k"], [1000, "b1k_10k"],
    [9999, "b1k_10k"], [10000, "b10k_100k"], [99999, "b10k_100k"], [100000, "b100k_500k"],
    [499999, "b100k_500k"], [500000, "gt500k"], [500001, "gt500k"],
  ];
  for (const [rows, want] of sizes) strictEqual(tableSizeBucketForRows(rows), want, `rows=${rows}`);
  const times: Array<[number, string]> = [
    [0, "lt1s"], [999, "lt1s"], [1000, "1_2s"], [1999, "1_2s"], [2000, "2_5s"],
    [4999, "2_5s"], [5000, "5_10s"], [9999, "5_10s"], [10000, "gt10s"], [600_000, "gt10s"],
  ];
  for (const [ms, want] of times) strictEqual(timeBucketForMs(ms), want, `ms=${ms}`);
  strictEqual(mcpDistinctToolsBucketFor(0), "0");
  strictEqual(mcpDistinctToolsBucketFor(1), "1-5");
  strictEqual(mcpDistinctToolsBucketFor(5), "1-5");
  strictEqual(mcpDistinctToolsBucketFor(6), "6-20");
  strictEqual(mcpDistinctToolsBucketFor(20), "6-20");
  strictEqual(mcpDistinctToolsBucketFor(21), "21+");
  strictEqual(pluginsEnabledBucketFor(0), "0");
  strictEqual(pluginsEnabledBucketFor(1), "1");
  strictEqual(pluginsEnabledBucketFor(2), "2-5");
  strictEqual(pluginsEnabledBucketFor(5), "2-5");
  strictEqual(pluginsEnabledBucketFor(6), "6+");
  // AiProviderId values from src/lib/ai-providers.ts.
  strictEqual(providerClassForProviderId("anthropic"), "anthropic");
  strictEqual(providerClassForProviderId("openai"), "openai");
  strictEqual(providerClassForProviderId("gemini"), "google");
  strictEqual(providerClassForProviderId("ollama-local"), "ollama");
  for (const id of ["muse", "openrouter", "deepseek", "qwen", "kimi", "glm", "custom-openai", "anything-else"]) {
    strictEqual(providerClassForProviderId(id), "other", id);
  }
});

check("consent defaults ON for never-asked installs, persists per category, and turning a category off discards its queued data", () => {
  resetStorage();
  deepStrictEqual(loadTelemetryConsent(), { usage: true, reliability: true }, "fresh never-asked defaults are on/on");
  saveTelemetryConsent({ reliability: false });
  deepStrictEqual(loadTelemetryConsent(), { usage: true, reliability: false }, "explicit reliability off respected, usage default stays on");
  saveTelemetryConsent({ usage: true });
  deepStrictEqual(loadTelemetryConsent(), { usage: true, reliability: false });
  saveTelemetryConsent({ reliability: true });
  deepStrictEqual(loadTelemetryConsent(), { usage: true, reliability: true });

  const both = buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH })!;
  strictEqual(enqueueTelemetryPayload(both), true);
  const usageDay = buildTelemetryPayload(
    fullRollups(),
    { ...CTX, day: "2026-01-16" },
    { consent: { usage: true, reliability: false } },
  )!;
  strictEqual(enqueueTelemetryPayload(usageDay), true);
  strictEqual(loadTelemetryQueue().length, 2);

  // Turning usage off stops collection AND discards queued usage immediately:
  // the mixed payload keeps only reliability; the usage-only payload goes away.
  saveTelemetryConsent({ usage: false });
  const after = loadTelemetryQueue();
  strictEqual(after.length, 1);
  ok(!("usage" in after[0]!) && "reliability" in after[0]!, "mixed payload stripped to reliability");
  assertAllowlisted(after[0]!);
  deepStrictEqual(loadTelemetryConsent(), { usage: false, reliability: true });
});

check("queue: one key, deduped by day, invalid refused, corrupt preserved, clear removes", () => {
  resetStorage();
  const payload = buildTelemetryPayload(fullRollups(), CTX, { consent: BOTH })!;
  strictEqual(enqueueTelemetryPayload(payload), true);
  strictEqual(enqueueTelemetryPayload(payload), false, "same day twice");
  strictEqual(
    enqueueTelemetryPayload({ ...payload, day: "2026-01-17", evil: 1 } as unknown as TelemetryPayload),
    false,
    "invalid shape refused",
  );
  deepStrictEqual(loadTelemetryQueue(), [payload]);
  ok(backing.has(TELEMETRY_QUEUE_KEY), "queue lives under the one key");
  const state = loadTelemetryQueueState();
  strictEqual(state.lastSentDay, null);

  // Corrupt stored bytes: load empty, original preserved under the backup key.
  backing.set(TELEMETRY_QUEUE_KEY, "{not json");
  deepStrictEqual(loadTelemetryQueue(), []);
  ok(backing.get(`${TELEMETRY_QUEUE_KEY}.corrupt-backup`) === "{not json", "corrupt original preserved");

  // A hand-poisoned queue entry is dropped on load, valid siblings kept.
  resetStorage();
  strictEqual(enqueueTelemetryPayload(payload), true);
  const env = JSON.parse(backing.get(TELEMETRY_QUEUE_KEY)!) as { payloads: unknown[] };
  env.payloads.push({ day: "2026-01-18", evil: "/Users/smitpatel/x" });
  backing.set(TELEMETRY_QUEUE_KEY, JSON.stringify(env));
  deepStrictEqual(loadTelemetryQueue(), [payload], "poisoned entry dropped on load");

  clearTelemetryQueue();
  deepStrictEqual(loadTelemetryQueue(), []);
  ok(!backing.has(TELEMETRY_QUEUE_KEY), "clear removes the key");
});

check("sample payload comes from the same builder, passes the gate, and shows every field", () => {
  resetStorage();
  const sample = buildSampleTelemetryPayload();
  assertAllowlisted(sample);
  deepStrictEqual(sample, SAMPLE_TELEMETRY_PAYLOAD);
  deepStrictEqual(keys(sample.usage!), [
    "aiChatDaysByProviderClass",
    "analysesRunByType",
    "exportsByFormat",
    "flowJoUsedDays",
    "graphsCreatedByType",
    "importsByFormat",
    "mcpDistinctToolsBucket",
    "pluginsEnabledBucket",
    "tableSizeBuckets",
  ]);
  deepStrictEqual(keys(sample.reliability!), [
    "cleanExits",
    "coldStartBucket",
    "errorClasses",
    "largeOpenBuckets",
    "refusedLaunches",
    "sessionsStarted",
    "updateStages",
  ]);
  strictEqual(sample.day, "2026-01-01", "the preview day is a fixed synthetic date");
});

console.log(`\n${n} checks passed`);
