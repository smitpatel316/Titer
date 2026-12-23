/// <reference types="node" />
// Round 10 Lane C pins: privacy-safe reliability telemetry counters.
//
// Run standalone: node --import tsx tests/plane10/telemetry-reliability.ts
//
// Pre-fix FAIL (base c122cf5d): src/lib/telemetry-reliability.ts does not
// exist, so every import below fails before any assertion runs; the
// source pins (error-log recorder call, updater stage notes, main.tsx
// session/cold-start calls, project-parse completion hook) also fail.
//
// Privacy pins are adversarial: poisoned inputs (paths, file names,
// project/table/column names, free-text error names/messages) are
// injected at every seam — recorders, stored JSON, bucket inputs — and
// the resulting rollup must contain NONE of it (allowlisted enum keys
// and counts only), or the recorder must drop the input entirely.
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  beginTelemetrySession,
  classifyErrorClass,
  clearTelemetryReliabilityData,
  countProjectDataRows,
  durationBucketOf,
  emptyReliabilityRollup,
  getReliabilityRollup,
  loadTelemetryReliabilityConsent,
  markCleanExit,
  noteColdStartInteractive,
  peekReliabilityState,
  recordColdStartMs,
  recordErrorClass,
  recordLargeOpen,
  recordRefusedLaunch,
  recordUpdateStage,
  rowsBucketOf,
  saveTelemetryReliabilityConsent,
  telemetryDayOf,
  TELEMETRY_RELIABILITY_CONSENT_KEY,
  TELEMETRY_RELIABILITY_KEY,
} from "../../src/lib/telemetry-reliability";
import { parseProjectTextAsync } from "../../src/lib/project-parse";
import { checkForUpdates, type UpdateDeps } from "../../src/updates";
import type { ChannelManifest } from "../../src/lib/channel";

const results: { name: string; ok: boolean; detail: string }[] = [];
async function t(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push({ name, ok: true, detail: "" });
  } catch (err) {
    results.push({ name, ok: false, detail: err instanceof Error ? err.message : String(err) });
  }
}

// ── Storage shim (the seam the module reads lazily) ────────────────────
const store = new Map<string, string>();
function installStorage(): void {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  };
}
function freshStorage(): void {
  store.clear();
  installStorage();
}

const D1 = new Date(2026, 0, 15, 12, 0, 0); // 2026-01-15 local
const D1S = "2026-01-15";
const D2 = new Date(2026, 0, 16, 9, 0, 0); // 2026-01-16 local
const D2S = "2026-01-16";

const POISON = "/Users/mansi/My Secret Project.pzfx cannot read column 'dose' TypeError";

function assertNoPoison(rollup: unknown, label: string): void {
  const json = JSON.stringify(rollup);
  for (const needle of ["mansi", "Secret Project", "pzfx", "dose", "TypeError", "/Users", "column"]) {
    ok(!json.includes(needle), `${label}: rollup must not contain ${JSON.stringify(needle)} (got ${json})`);
  }
}

// ── Consent ─────────────────────────────────────────────────────────────

await t("declined under the old ask: recorders store nothing while off", () => {
  freshStorage();
  store.set("titer.telemetry.asked", "1");
  strictEqual(loadTelemetryReliabilityConsent(), false, "settled ask + absent key (a decline) reads off");
  beginTelemetrySession(D1);
  recordErrorClass("uncaught-exception", "TypeError");
  recordColdStartMs(500, D1);
  recordLargeOpen(5000, 3000, D1);
  recordUpdateStage("check", "ok", D1);
  recordRefusedLaunch(D1);
  markCleanExit();
  ok(!store.has(TELEMETRY_RELIABILITY_KEY), "no data key written while consent is off");
  deepStrictEqual(getReliabilityRollup(D1S), emptyReliabilityRollup());
});

await t("turning consent OFF discards queued data immediately", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  strictEqual(loadTelemetryReliabilityConsent(), true);
  recordColdStartMs(500, D1);
  ok(store.has(TELEMETRY_RELIABILITY_KEY), "data queued while on");
  saveTelemetryReliabilityConsent(false);
  strictEqual(loadTelemetryReliabilityConsent(), false);
  ok(!store.has(TELEMETRY_RELIABILITY_KEY), "queued data discarded on opt-out");
  strictEqual(store.get(TELEMETRY_RELIABILITY_CONSENT_KEY), "0");
  recordColdStartMs(500, D1);
  ok(!store.has(TELEMETRY_RELIABILITY_KEY), "still nothing stored after opt-out");
});

// ── Session markers / crash lifecycle ───────────────────────────────────

await t("session lifecycle: clean exit, then start-without-exit counts one crash on its start day", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  beginTelemetrySession(D1);
  strictEqual(getReliabilityRollup(D1S).sessionsStarted, 1);
  strictEqual(peekReliabilityState().pendingDay, D1S);
  markCleanExit();
  strictEqual(getReliabilityRollup(D1S).cleanExits, 1);
  strictEqual(peekReliabilityState().pendingDay, null, "clean exit clears the marker");
  markCleanExit();
  strictEqual(getReliabilityRollup(D1S).cleanExits, 1, "double clean-exit is a no-op");
  // Second session same day, then a crash (no clean exit): the NEXT
  // launch (D2) must attribute exactly one crash to D1.
  beginTelemetrySession(D1);
  strictEqual(getReliabilityRollup(D1S).sessionsStarted, 2);
  beginTelemetrySession(D2);
  strictEqual(getReliabilityRollup(D1S).crashes, 1, "crash attributed to the crashed session's start day");
  strictEqual(getReliabilityRollup(D1S).cleanExits, 1);
  strictEqual(getReliabilityRollup(D2S).sessionsStarted, 1);
  strictEqual(getReliabilityRollup(D2S).crashes, 0);
  strictEqual(peekReliabilityState().pendingDay, D2S);
});

await t("day strings are YYYY-MM-DD local and the only timestamp shape kept", () => {
  strictEqual(telemetryDayOf(D1), D1S);
  strictEqual(telemetryDayOf(new Date(2026, 11, 3, 23, 59)), "2026-12-03");
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  beginTelemetrySession(D1);
  const raw = store.get(TELEMETRY_RELIABILITY_KEY) ?? "";
  ok(!raw.includes("T12:"), "no time-of-day persisted");
  ok(!/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}/i.test(raw), "no UUID/session-id persisted");
});

// ── Buckets ─────────────────────────────────────────────────────────────

await t("duration bucket boundaries (lower bound inclusive)", () => {
  const cases: [number, string][] = [
    [0, "lt1s"], [999, "lt1s"], [1000, "1_2s"], [1999, "1_2s"], [2000, "2_5s"],
    [4999, "2_5s"], [5000, "5_10s"], [9999, "5_10s"], [10_000, "gt10s"], [3_600_000, "gt10s"],
  ];
  for (const [ms, want] of cases) strictEqual(durationBucketOf(ms), want, `${ms}ms`);
});

await t("rows bucket boundaries match the usage tableSizeBuckets keys", () => {
  const cases: [number, string][] = [
    [0, "lt100"], [99, "lt100"], [100, "b100_1k"], [999, "b100_1k"], [1000, "b1k_10k"],
    [9999, "b1k_10k"], [10_000, "b10k_100k"], [99_999, "b10k_100k"], [100_000, "b100k_500k"],
    [499_999, "b100k_500k"], [500_000, "gt500k"], [5_000_000, "gt500k"],
  ];
  for (const [rows, want] of cases) strictEqual(rowsBucketOf(rows), want, `${rows} rows`);
});

await t("cold-start recorder buckets durations and drops poisoned inputs", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  recordColdStartMs(500, D1);
  recordColdStartMs(1500, D1);
  recordColdStartMs(3000, D1);
  noteColdStartInteractive(7000, D1);
  recordColdStartMs(20_000, D1);
  recordColdStartMs(Number.NaN, D1);
  recordColdStartMs(-1, D1);
  recordColdStartMs(Number.POSITIVE_INFINITY, D1);
  recordColdStartMs(POISON as unknown as number, D1);
  deepStrictEqual(getReliabilityRollup(D1S).coldStartBucket, { lt1s: 1, "1_2s": 1, "2_5s": 1, "5_10s": 1, gt10s: 1 });
  assertNoPoison(getReliabilityRollup(D1S), "cold-start");
});

// ── Error classes (existing taxonomy only, poison-proof) ────────────────

await t("classifyErrorClass maps only the existing taxonomy, everything else is other", () => {
  strictEqual(classifyErrorClass("uncaught-exception", "TypeError"), "uncaught-exception");
  strictEqual(classifyErrorClass("uncaught-exception", POISON), "uncaught-exception", "poisoned name cannot change the class");
  strictEqual(classifyErrorClass("unhandled-rejection", "RangeError"), "unhandled-rejection");
  strictEqual(classifyErrorClass("rust-panic", "panic"), "rust-panic");
  strictEqual(classifyErrorClass("anything", "panic"), "rust-panic");
  strictEqual(classifyErrorClass(POISON, "TypeError"), "other");
  strictEqual(classifyErrorClass(undefined, undefined), "other");
  strictEqual(classifyErrorClass(null, 42), "other");
  strictEqual(classifyErrorClass({ kind: "uncaught-exception" }), "other");
});

await t("recordErrorClass counts classes only — messages/names/paths never enter the rollup", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  recordErrorClass("uncaught-exception", POISON, D1);
  recordErrorClass("unhandled-rejection", POISON, D1);
  recordErrorClass("rust-panic", "panic", D1);
  recordErrorClass(POISON, POISON, D1);
  const rollup = getReliabilityRollup(D1S);
  deepStrictEqual(rollup.errorClasses, { "uncaught-exception": 1, "unhandled-rejection": 1, "rust-panic": 1, other: 1 });
  assertNoPoison(rollup, "errorClasses");
  assertNoPoison(store.get(TELEMETRY_RELIABILITY_KEY) ?? "", "stored queue");
});

// ── Large-open buckets + row counting ───────────────────────────────────

await t("large-open recorder buckets rows × duration and drops invalid inputs", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  recordLargeOpen(150_000, 3000, D1);
  recordLargeOpen(50, 500, D1);
  recordLargeOpen(Number.NaN, 100, D1);
  recordLargeOpen(100, Number.NaN, D1);
  recordLargeOpen(-5, 100, D1);
  recordLargeOpen(100, -5, D1);
  recordLargeOpen("5000" as unknown as number, 100, D1);
  recordLargeOpen(POISON as unknown as number, 100, D1);
  deepStrictEqual(getReliabilityRollup(D1S).largeOpenBuckets, {
    b100k_500k: { "2_5s": 1 },
    lt100: { lt1s: 1 },
  });
  assertNoPoison(getReliabilityRollup(D1S), "largeOpen");
});

await t("countProjectDataRows sums data.rows only and never throws on poisoned shapes", () => {
  const rows = (n: number) => Array.from({ length: n }, () => ["1"]);
  const payload = {
    nodes: {
      a: { data: { rows: rows(3) }, frozenData: { rows: rows(99) } },
      b: { data: { rows: rows(2) } },
      c: { data: {} },
      d: null,
    },
  };
  strictEqual(countProjectDataRows(payload), 5, "frozen duplicates excluded");
  strictEqual(countProjectDataRows(null), 0);
  strictEqual(countProjectDataRows(POISON), 0);
  strictEqual(countProjectDataRows({ nodes: "x" }), 0);
  strictEqual(countProjectDataRows({ nodes: { a: { data: { rows: "no" } } } }), 0);
});

await t("parseProjectTextAsync completion records a large-open bucket; failed parses record nothing", async () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  const okResult = await parseProjectTextAsync("", { allowEmpty: true });
  ok(!("error" in okResult), "empty allowEmpty parse succeeds (seeded project)");
  const afterOk = getReliabilityRollup(telemetryDayOf());
  const total = Object.values(afterOk.largeOpenBuckets).reduce((n, inner) => n + Object.values(inner ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
  strictEqual(total, 1, "one completed open recorded");
  const bad = await parseProjectTextAsync("{}", { allowEmpty: true });
  ok("error" in bad, "foreign text errors");
  const afterBad = getReliabilityRollup(telemetryDayOf());
  const total2 = Object.values(afterBad.largeOpenBuckets).reduce((n, inner) => n + Object.values(inner ?? {}).reduce((a, b) => a + (b ?? 0), 0), 0);
  strictEqual(total2, 1, "failed parse recorded nothing");
});

// ── Update stages ───────────────────────────────────────────────────────

await t("recordUpdateStage validates stage/outcome and drops poisoned values", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  recordUpdateStage("check", "ok", D1);
  recordUpdateStage("check", "fail", D1);
  recordUpdateStage("download", "ok", D1);
  recordUpdateStage("install", "fail", D1);
  recordUpdateStage("relaunch", "ok", D1);
  recordUpdateStage("check; DROP", "ok", D1);
  recordUpdateStage(POISON, "ok", D1);
  recordUpdateStage("check", POISON, D1);
  recordUpdateStage("check", "OK", D1);
  const rollup = getReliabilityRollup(D1S);
  deepStrictEqual(rollup.updateStages, {
    check: { ok: 1, fail: 1 },
    download: { ok: 1, fail: 0 },
    install: { ok: 0, fail: 1 },
    relaunch: { ok: 1, fail: 0 },
  });
  assertNoPoison(rollup, "updateStages");
});

await t("recordRefusedLaunch increments the schema counter", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  recordRefusedLaunch(D1);
  recordRefusedLaunch(D1);
  strictEqual(getReliabilityRollup(D1S).refusedLaunches, 2);
});

// ── Stored-state sanitization (hand-edited store cannot inject fields) ──

await t("corrupt stored JSON reads as empty and recorders recover without throwing", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  store.set(TELEMETRY_RELIABILITY_KEY, "not json {{{");
  deepStrictEqual(getReliabilityRollup(D1S), emptyReliabilityRollup());
  recordColdStartMs(500, D1);
  strictEqual(getReliabilityRollup(D1S).coldStartBucket.lt1s, 1, "recorder overwrote the corrupt store");
});

await t("poisoned stored JSON is sanitized to allowlisted fields and counts only", () => {
  freshStorage();
  saveTelemetryReliabilityConsent(true);
  store.set(
    TELEMETRY_RELIABILITY_KEY,
    JSON.stringify({
      pendingDay: POISON,
      days: {
        [D1S]: {
          sessionsStarted: 3,
          evil: POISON,
          errorClasses: { other: 2, [POISON]: 7, "uncaught-exception": -4 },
          coldStartBucket: { lt1s: 1.9, gt10s: "many" },
          updateStages: { check: { ok: 1, fail: 2, evil: 9 }, [POISON]: { ok: 1 } },
        },
        [POISON]: { sessionsStarted: 99 },
      },
    }),
  );
  const rollup = getReliabilityRollup(D1S);
  strictEqual(rollup.sessionsStarted, 3);
  deepStrictEqual(rollup.errorClasses, { other: 2 }, "unknown classes and negative counts dropped");
  deepStrictEqual(rollup.coldStartBucket, { lt1s: 1 }, "fractional floored, non-numbers dropped");
  deepStrictEqual(rollup.updateStages.check, { ok: 1, fail: 2 });
  assertNoPoison(rollup, "sanitized rollup");
  strictEqual(peekReliabilityState().pendingDay, null, "poisoned pendingDay dropped");
  deepStrictEqual(Object.keys(peekReliabilityState().days), [D1S], "poisoned day keys dropped");
});

// ── Fail-silent under throwing storage ──────────────────────────────────

await t("throwing storage: every public function is fail-silent", () => {
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: () => { throw new Error("denied " + POISON); },
    setItem: () => { throw new Error("full"); },
    removeItem: () => { throw new Error("denied"); },
  };
  // Consent reads off under throwing storage; force the "1" path by
  // catching: load/save/record must simply not throw.
  loadTelemetryReliabilityConsent();
  saveTelemetryReliabilityConsent(true);
  saveTelemetryReliabilityConsent(false);
  beginTelemetrySession(D1);
  markCleanExit();
  recordErrorClass("uncaught-exception", POISON, D1);
  recordColdStartMs(100, D1);
  noteColdStartInteractive(100, D1);
  recordLargeOpen(100, 100, D1);
  recordUpdateStage("check", "ok", D1);
  recordRefusedLaunch(D1);
  getReliabilityRollup(D1S);
  peekReliabilityState();
  clearTelemetryReliabilityData();
  installStorage();
});

// ── Updater integration through the real checkForUpdates flow ───────────

const MAC_ASSET = { url: "https://titer.smitpatel.net/downloads/Titer-2.0.10.zip", sha256: "0".repeat(64), size: 137190059 };
const OPTIONAL: ChannelManifest = { version: "2.0.10", update: MAC_ASSET };

function makeUpdateDeps(manifest: ChannelManifest | null, behaviour: Partial<UpdateDeps> = {}) {
  const stages: string[] = [];
  const deps: UpdateDeps = {
    isNative: true,
    isMacOs: () => true,
    appVersion: async () => "2.0.9",
    fetchChannelManifest: async () => manifest,
    lastChannelFetchError: () => null,
    latestVersion: async () => "2.0.10",
    askToUpdate: async () => true,
    askToDownloadManually: async () => false,
    askToRetryUpdate: async () => false,
    downloadUpdate: async () => "/tmp/Titer-update.zip",
    applyUpdate: async () => "restarting",
    openLink: () => {},
    alert: async () => {},
    quitApp: async () => {},
    noteUpdateStage: (stage, outcome) => void stages.push(`${stage}:${outcome}`),
    ...behaviour,
  };
  return { deps, stages };
}

await t("updater happy path notes check/download/install/relaunch ok", async () => {
  const h = makeUpdateDeps(OPTIONAL);
  strictEqual(await checkForUpdates(false, h.deps), true);
  // Exactly one note per stage; check:ok is noted when the manifest
  // flow settles (after the in-flow install), so compare as a set.
  deepStrictEqual([...h.stages].sort(), ["check:ok", "download:ok", "install:ok", "relaunch:ok"]);
});

await t("updater download failure notes download:fail only (check already ok)", async () => {
  const h = makeUpdateDeps(OPTIONAL, {
    downloadUpdate: async () => { throw new Error("network down at /Users/mansi/x.zip"); },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  deepStrictEqual([...h.stages].sort(), ["check:ok", "download:fail"]);
  assertNoPoison(h.stages, "updater stages");
});

await t("updater apply failure notes download:ok then install:fail", async () => {
  const h = makeUpdateDeps(OPTIONAL, {
    applyUpdate: async () => { throw new Error("version stamp mismatch"); },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  deepStrictEqual([...h.stages].sort(), ["check:ok", "download:ok", "install:fail"]);
});

await t("updater already-downloading refusal records NO outcome (owning window counts it)", async () => {
  const h = makeUpdateDeps(OPTIONAL, {
    downloadUpdate: async () => { throw new Error("an update is already downloading in another window; wait"); },
  });
  strictEqual(await checkForUpdates(false, h.deps), true);
  deepStrictEqual(h.stages, ["check:ok"]);
});

await t("updater unreachable channel notes check:fail", async () => {
  const h = makeUpdateDeps(null, {
    lastChannelFetchError: () => "curl: (6) could not resolve host",
    latestVersion: async () => "2.0.9",
  });
  strictEqual(await checkForUpdates(false, h.deps), false);
  deepStrictEqual(h.stages, ["check:fail"]);
});

await t("updater up-to-date manifest notes check:ok", async () => {
  const h = makeUpdateDeps({ version: "2.0.9", update: MAC_ASSET });
  strictEqual(await checkForUpdates(false, h.deps), true);
  deepStrictEqual(h.stages, ["check:ok"]);
});

// ── Source pins: wiring seams + seq 788 inventory ───────────────────────

await t("source pins: recorder seams are wired at the real stage points", () => {
  const errorLog = readFileSync("src/lib/error-log.ts", "utf8");
  ok(errorLog.includes("recordErrorClass(kind, errorType)"), "error-log counts by class at capture");
  ok(!errorLog.includes("recordErrorClass(kind, errorType, message)"), "message never passed to the recorder");
  const updates = readFileSync("src/updates.ts", "utf8");
  for (const needle of ['"check"', '"download"', '"install"', '"relaunch"']) {
    ok(updates.includes(`noteUpdateStage?.(${needle}`) || updates.includes(`noteUpdateStage?.(updatePhase`), `updates.ts notes ${needle}`);
  }
  const main = readFileSync("src/main.tsx", "utf8");
  ok(main.includes("beginTelemetrySession("), "session begins at launch");
  ok(main.includes("noteColdStartInteractive()"), "cold start noted after first render");
  const parse = readFileSync("src/lib/project-parse.ts", "utf8");
  ok(parse.includes("recordLargeOpen(countProjectDataRows(result.project)"), "project-open hook at parse completion");
});

await t("seq 788 inventory: the only launch refusal is the Rust session gate pre-window (no frontend path)", () => {
  const rustMain = readFileSync("src-tauri/src/main.rs", "utf8");
  ok(rustMain.includes("SessionGate::NoGui"), "session-gate refusal exists");
  ok(rustMain.includes("app.handle().exit(3)"), "refusal exits the process before any window");
  const cargo = readFileSync("src-tauri/Cargo.toml", "utf8");
  ok(!cargo.includes("single-instance"), "no single-instance refusal path exists to count");
  const gate = readFileSync("src-tauri/src/session_gate.rs", "utf8");
  ok(gate.includes("pub fn check_gui_session()"), "gate is the refusal implementation");
});

// ── Summary ─────────────────────────────────────────────────────────────

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"} ${r.name}${r.ok ? "" : ` — ${r.detail}`}`);
console.log(`\ntelemetry-reliability: ${results.length - failed.length}/${results.length} passed`);
if (failed.length > 0) process.exit(1);
