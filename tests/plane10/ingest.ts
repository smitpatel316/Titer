/// <reference types="node" />
// Round 10 Lane E pins: the telemetry ingest reference validator,
// aggregator, retention purge, suppression, rate limiter, handler, and
// client sender. Privacy attacks are first-class: poisoned inputs
// (names, paths, free text, IP/UA-shaped fields) injected at every seam
// must produce rejection or a payload containing none of it.
// Run: node --import tsx tests/plane10/ingest.ts
import { deepStrictEqual, equal, ok } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  ANALYSIS_TYPE_KEYS, GRAPH_TYPE_KEYS, RateLimiter, SMALL_CELL_MIN_INSTALLS,
  aggregatePayloads, crashFreeRatioView, handleIngest, payloadByteLength,
  purgeRawRecords, rankedCountsView, suppressBelowThreshold,
  updateFunnelView, validateTelemetryPayload, versionAdoptionView,
  type TelemetryPayload,
} from "../../src/lib/telemetry-ingest";
import { TELEMETRY_INGEST_URL, sendTelemetryPayload } from "../../src/lib/telemetry-send";

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}
async function checkAsync(name: string, fn: () => Promise<void>) {
  await fn();
  passed++;
  console.log(`ok - ${name}`);
}

const base = (): TelemetryPayload => ({
  v: 1, day: "2026-12-13", platform: "macos", arch: "arm64",
  appVersion: "2.4.0", osMajor: 15,
  usage: {
    analysesRunByType: { anova: 3, "t-test": 0 } as never,
    graphsCreatedByType: { "xy-scatter": 2 },
    importsByFormat: { csv: 1, pzfx: 2 },
    exportsByFormat: { xlsx: 1 },
    tableSizeBuckets: { lt100: 4, b1k_10k: 1 },
    aiChatDaysByProviderClass: { anthropic: 1 },
    mcpDistinctToolsBucket: "1-5",
    pluginsEnabledBucket: "0",
    flowJoUsedDays: 0,
  },
  reliability: {
    sessionsStarted: 2, cleanExits: 2, crashes: 0,
    errorClasses: { "uncaught-exception": 1 },
    coldStartBucket: { "1_2s": 1 },
    largeOpenBuckets: { b1k_10k: { "2_5s": 1 } },
    updateStages: { check: { ok: 1, fail: 0 } },
    refusedLaunches: 0,
  },
});
// "t-test" is not in the 62-type union; the valid fixture uses only real keys.
function validPayload(): TelemetryPayload {
  const p = base();
  p.usage!.analysesRunByType = { anova: 3, correlation: 1 };
  return p;
}

check("accepts a full Lane-A-shaped payload", () => {
  const r = validateTelemetryPayload(validPayload());
  equal(r.ok, true, JSON.stringify(r.ok ? "" : r.errors));
});

check("rejects a ping-only payload (no rollups, sweep 131)", () => {
  const r = validateTelemetryPayload({ v: 1, day: "2026-12-13", platform: "linux", arch: "x64", appVersion: "2.4.0", osMajor: null });
  equal(r.ok, false);
});

check("rejects unknown top-level fields (IP/UA/identity-shaped)", () => {
  for (const poison of [
    { ip: "203.0.113.7" }, { userAgent: "Mozilla/5.0" }, { installId: "abc-123" },
    { deviceId: "x" }, { email: "a@b.c" }, { user: "mansi" },
  ]) {
    const r = validateTelemetryPayload({ ...validPayload(), ...poison });
    equal(r.ok, false, JSON.stringify(poison));
  }
});

check("rejects unknown nested fields in usage/reliability/updateStages", () => {
  const p1 = validPayload(); (p1.usage as unknown as Record<string, unknown>)["projectName"] = "secret-lab-data";
  equal(validateTelemetryPayload(p1).ok, false);
  const p2 = validPayload(); (p2.reliability as unknown as Record<string, unknown>)["filePath"] = "/Users/mansi/lab/file.pzfx";
  equal(validateTelemetryPayload(p2).ok, false);
  const p3 = validPayload(); p3.reliability!.updateStages = { check: { ok: 1, fail: 0, path: "/tmp/x" } as never };
  equal(validateTelemetryPayload(p3).ok, false);
  const p4 = validPayload(); p4.reliability!.updateStages = { explode: { ok: 1, fail: 0 } };
  equal(validateTelemetryPayload(p4).ok, false);
});

check("rejects free-text and name/path-shaped map keys and values", () => {
  const p1 = validPayload(); p1.usage!.analysesRunByType = { "/Users/mansi/data.csv": 1 };
  equal(validateTelemetryPayload(p1).ok, false);
  const p2 = validPayload(); p2.usage!.analysesRunByType = { anova: "lots" as never };
  equal(validateTelemetryPayload(p2).ok, false);
  const p3 = validPayload(); p3.reliability!.errorClasses = { "TypeError: cannot read /Users/mansi/x": 1 };
  equal(validateTelemetryPayload(p3).ok, false);
  const p4 = validPayload(); p4.usage!.mcpDistinctToolsBucket = "my-secret-tool-name";
  equal(validateTelemetryPayload(p4).ok, false);
  const p5 = validPayload(); p5.usage!.importsByFormat = { "C:\\Users\\mansi\\f.xlsx": 1 };
  equal(validateTelemetryPayload(p5).ok, false);
});

check("rejects bad day formats and impossible dates", () => {
  for (const day of ["2026-12-13T10:00:00Z", "13/12/2026", "2026-2-3", "2026-02-30", "2026-13-01", "", 20261213]) {
    equal(validateTelemetryPayload({ ...validPayload(), day }).ok, false, JSON.stringify(day));
  }
});

check("rejects negative, float, huge, and non-number counts", () => {
  for (const bad of [-1, 1.5, 1_000_001, Number.NaN, Infinity, "3"]) {
    const p = validPayload(); p.reliability!.crashes = bad as never;
    equal(validateTelemetryPayload(p).ok, false, JSON.stringify(bad));
  }
});

check("rejects bad enums, versions, osMajor, and schema versions", () => {
  equal(validateTelemetryPayload({ ...validPayload(), platform: "mac os x" }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), arch: "Apple Silicon" }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), appVersion: "2.4" }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), appVersion: "2.4.0-beta/../x" }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), osMajor: "15" }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), osMajor: 99 }).ok, false);
  equal(validateTelemetryPayload({ ...validPayload(), v: 2 }).ok, false);
  equal(validateTelemetryPayload(null).ok, false);
  equal(validateTelemetryPayload([1, 2]).ok, false);
  equal(validateTelemetryPayload("x").ok, false);
});

check("rejects oversized payloads by byte length", () => {
  equal(validateTelemetryPayload(validPayload(), 16_385).ok, false);
  equal(validateTelemetryPayload(validPayload(), 16_384).ok, true);
  ok(payloadByteLength("é".repeat(10)) === 20, "UTF-8 byte length, not chars");
});

check("validator key mirrors match the source unions exactly (drift pin)", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const extract = (file: string, type: string) => {
    const src = readFileSync(join(root, file), "utf8");
    const m = new RegExp(`export type ${type} =\\n([\\s\\S]*?);`).exec(src);
    ok(m, `${type} found in ${file}`);
    return [...m![1]!.matchAll(/"([^"]+)"/g)].map((x) => x[1]!);
  };
  deepStrictEqual([...ANALYSIS_TYPE_KEYS].sort(), extract("src/stats/types.ts", "AnalysisType").sort());
  equal(ANALYSIS_TYPE_KEYS.length, 62);
  deepStrictEqual([...GRAPH_TYPE_KEYS].sort(), extract("src/store/types.ts", "GraphType").sort());
});

check("aggregation folds cells by day/version/platform/arch/osMajor", () => {
  const a = validPayload();
  const b = validPayload(); b.usage!.analysesRunByType = { anova: 2 };
  b.reliability!.updateStages = { check: { ok: 0, fail: 1 }, download: { ok: 1, fail: 0 } };
  const c = validPayload(); c.platform = "windows"; c.arch = "x64"; c.osMajor = 11;
  const cells = aggregatePayloads([a, b, c]);
  equal(cells.length, 2);
  const mac = cells.find((x) => x.platform === "macos")!;
  equal(mac.installs, 2);
  equal(mac.usage.analysesRunByType!.anova, 5);
  equal(mac.usage.analysesRunByType!.correlation, 1); // only `a` ran one; `b` ran none
  equal(mac.reliability.cleanExits, 4);
  equal(mac.reliability.updateStages!.check.fail, 1);
  equal(mac.reliability.updateStages!.download.ok, 1);
  // Inputs unmutated.
  equal(a.usage!.analysesRunByType!.anova, 3);
});

check("retention purge boundary: day 30 kept, day 31 purged", () => {
  const recs = [
    { day: "2026-12-13", id: 0 }, // today
    { day: "2026-11-13", id: 30 }, // exactly 30 days before 2026-12-13
    { day: "2026-11-12", id: 31 }, // 31 days before
    { day: "2025-01-01", id: 99 },
  ];
  const { keep, purge } = purgeRawRecords(recs, "2026-12-13");
  deepStrictEqual(keep.map((r) => r.id), [0, 30]);
  deepStrictEqual(purge.map((r) => r.id), [31, 99]);
});

check("small-cell suppression: <10 installs suppress, 10 shows", () => {
  equal(suppressBelowThreshold(7, 9), null);
  equal(suppressBelowThreshold(7, SMALL_CELL_MIN_INSTALLS), 7);
  equal(suppressBelowThreshold(0, 0), null);
});

check("views: adoption, ranked counts, crash-free, funnel arithmetic", () => {
  const many = Array.from({ length: 12 }, () => validPayload());
  const cells = aggregatePayloads(many);
  deepStrictEqual(versionAdoptionView(cells), [{ appVersion: "2.4.0", platform: "macos", installs: 12 }]);
  const ranked = rankedCountsView(cells, (c) => c.usage.analysesRunByType);
  equal(ranked[0]!.key, "anova");
  equal(ranked[0]!.count, 36);
  equal(crashFreeRatioView(cells), 1);
  const funnel = updateFunnelView(cells);
  equal(funnel[0]!.stage, "check");
  equal(funnel[0]!.ok, 12);
  equal(funnel[0]!.fail, 0);
  equal(funnel[0]!.okRate, 1);
  // Below threshold everything suppresses.
  const few = aggregatePayloads([validPayload()]);
  equal(versionAdoptionView(few)[0]!.installs, null);
  equal(rankedCountsView(few, (c) => c.usage.analysesRunByType)[0]!.count, null);
  equal(crashFreeRatioView(few), null);
  equal(updateFunnelView(few)[0]!.okRate, null);
});

check("crash-free ratio math and zero-exit null", () => {
  const cells = [{ day: "2026-12-13", appVersion: "2.4.0", platform: "macos", arch: "arm64", osMajor: 15, installs: 20, usage: {}, reliability: { cleanExits: 30, crashes: 10 } }];
  equal(crashFreeRatioView(cells), 0.75);
  const none = [{ ...cells[0]!, reliability: { cleanExits: 0, crashes: 0 } }];
  equal(crashFreeRatioView(none), null);
});

check("rate limiter: burst 3, refill over time, per-key isolation, cap", () => {
  const rl = new RateLimiter({ capacity: 3, refillMs: 1000, maxKeys: 2 });
  equal(rl.allow("a", 0), true); equal(rl.allow("a", 0), true); equal(rl.allow("a", 0), true);
  equal(rl.allow("a", 0), false);
  equal(rl.allow("b", 0), true); // independent key
  equal(rl.allow("a", 1000), true); // one token refilled
  equal(rl.allow("a", 1000), false);
  rl.allow("c", 2000);
  ok(rl.trackedKeys() <= 2, "map capped");
});

check("handler: accepted / invalid-json / too-large / invalid-payload / rate-limited", () => {
  const rl = new RateLimiter({ capacity: 100 });
  const good = handleIngest({ bodyText: JSON.stringify(validPayload()), rateKey: "k", nowMs: 0 }, rl);
  equal(good.status, 202); equal(good.code, "accepted"); ok(good.payload);
  equal(handleIngest({ bodyText: "{nope", rateKey: "k", nowMs: 0 }, rl).code, "invalid-json");
  equal(handleIngest({ bodyText: " ".repeat(16_385), rateKey: "k", nowMs: 0 }, rl).code, "too-large");
  const poisoned = { ...validPayload(), ip: "203.0.113.7" };
  const pres = handleIngest({ bodyText: JSON.stringify(poisoned), rateKey: "k", nowMs: 0 }, rl);
  equal(pres.code, "invalid-payload");
  equal(pres.payload, undefined);
  const rl2 = new RateLimiter({ capacity: 1, refillMs: 60_000 });
  equal(handleIngest({ bodyText: JSON.stringify(validPayload()), rateKey: "k", nowMs: 0 }, rl2).status, 202);
  equal(handleIngest({ bodyText: JSON.stringify(validPayload()), rateKey: "k", nowMs: 0 }, rl2).status, 429);
  // The accepted payload carries no rate key: stored shape == sent shape.
  deepStrictEqual(Object.keys(good.payload!).sort(), Object.keys(validPayload()).sort());
});

check("sender endpoint derives from the channel host", () => {
  equal(TELEMETRY_INGEST_URL, "https://titer.smitpatel.net/channel/telemetry");
});

await checkAsync("sender: ≤1/day guard, poisoned never posts, offline silent + unmarked", async () => {
  const store = new Map<string, string>();
  const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  let posts = 0;
  const okPost = async () => { posts++; return true; };
  equal(await sendTelemetryPayload(validPayload(), { post: okPost, storage }), "sent");
  equal(await sendTelemetryPayload(validPayload(), { post: okPost, storage }), "already-sent-today");
  equal(posts, 1);
  // Poisoned rollup: rejected client-side, never posted.
  const poisoned = validPayload(); poisoned.usage!.analysesRunByType = { "/Users/mansi/secret.csv": 1 };
  equal(await sendTelemetryPayload(poisoned, { post: okPost, storage: { getItem: () => null, setItem: () => {} } }), "invalid-payload");
  equal(posts, 1);
  // Offline: resolves failed (never throws), day NOT marked, retry works.
  const s2 = new Map<string, string>();
  const st2 = { getItem: (k: string) => s2.get(k) ?? null, setItem: (k: string, v: string) => void s2.set(k, v) };
  equal(await sendTelemetryPayload(validPayload(), { post: async () => false, storage: st2 }), "failed");
  equal(s2.size, 0);
  equal(await sendTelemetryPayload(validPayload(), { post: okPost, storage: st2 }), "sent");
  // A post that throws still resolves failed, never rejects.
  equal(await sendTelemetryPayload(validPayload(), { post: async () => { throw new Error("boom"); }, storage: { getItem: () => null, setItem: () => {} } }), "failed");
});

console.log(`\nplane10/ingest: ${passed} checks passed`);
