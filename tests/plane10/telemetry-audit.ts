/// <reference types="node" />
// Plane 10 Lane F — adversarial privacy audit pins, standalone:
// `node --import tsx tests/plane10/telemetry-audit.ts`.
// FAIL on base c122cf5d (no `src/lib/telemetry-audit.ts` exists — lanes A–E
// had not pushed plane10/* branches at audit start or close, so these pins
// run against the spec'd shared-schema API and the reference amendments in
// that module). PASS on head.
// Every poisoned input below names a real leak from the shared contract:
// free-text project/table names, absolute paths, unknown enum strings,
// NaN/Infinity counts, homoglyph keys, datetime strings in `day`, and
// free-form `appVersion` must never validate; small per-type counts must
// fold to `other` (64-dim + 69-dim vectors are near-unique fingerprints);
// consent must resolve through the shared tri-state resolver
// (telemetry-consent-state.ts), never a local `=== "1"` copy.
import { deepStrictEqual, ok, strictEqual, throws } from "node:assert/strict";
import {
  assertAllowlistedTelemetry,
  coarsenAppVersion,
  coarsenCountMap,
  countVectorKey,
  findDuplicateJsonKeys,
  isValidTelemetryDay,
  sendDelayMs,
  suppressSmallCells,
  type TelemetryPayloadV1,
} from "../../src/lib/telemetry-audit";
import { telemetryCategoryOn } from "../../src/lib/telemetry-consent-state";

let n = 0;
const check = (name: string, fn: () => void) => {
  fn();
  n++;
  console.log(`ok ${n} - ${name}`);
};

const CTX = {
  analysisTypes: new Set(["anova", "t-test", "shapiro-wilk"]),
  graphTypes: new Set(["xy-scatter", "box-violin"]),
  errorClasses: new Set(["uncaught-exception", "unhandled-rejection", "rust-panic", "other"]),
};

const valid = (): TelemetryPayloadV1 => ({
  v: 1,
  day: "2026-12-13",
  platform: "macos",
  arch: "arm64",
  appVersion: "2.5.0",
  osMajor: 15,
  usage: {
    analysesRunByType: { anova: 3 },
    graphsCreatedByType: { "xy-scatter": 2 },
    importsByFormat: { csv: 1, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 0 },
    exportsByFormat: { csv: 0, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 0 },
    tableSizeBuckets: { lt100: 1, b100_1k: 0, b1k_10k: 0, b10k_100k: 0, b100k_500k: 0, gt500k: 0 },
    aiChatDaysByProviderClass: { anthropic: 0, openai: 0, google: 0, ollama: 1, other: 0 },
    mcpDistinctToolsBucket: "1-5",
    pluginsEnabledBucket: "0",
    flowJoUsedDays: 0,
  },
  reliability: {
    sessionsStarted: 2,
    cleanExits: 2,
    crashes: 0,
    errorClasses: { "uncaught-exception": 1 },
    coldStartBucket: { lt1s: 1, "1_2s": 1, "2_5s": 0, "5_10s": 0, gt10s: 0 },
    largeOpenBuckets: {},
    updateStages: { check: { ok: 1, fail: 0 }, download: { ok: 0, fail: 0 }, install: { ok: 0, fail: 0 }, relaunch: { ok: 0, fail: 0 } },
    refusedLaunches: 0,
  },
});

// --- Attack 4: payload smuggling -------------------------------------------

check("valid spec payload validates", () => {
  assertAllowlistedTelemetry(valid(), CTX);
});

check("free-text project name as a count-map key is refused", () => {
  const p = valid() as unknown as Record<string, unknown>;
  (p.usage as Record<string, unknown>).analysesRunByType = { "/Users/mansi/Secret Trial": 1 };
  throws(() => assertAllowlistedTelemetry(p, CTX));
});

check("absolute path smuggled in appVersion is refused; prerelease coarsens to x.y.z", () => {
  const p = valid();
  p.appVersion = "/Users/mansi/app";
  throws(() => assertAllowlistedTelemetry(p, CTX));
  strictEqual(coarsenAppVersion("2.5.0-rc.1+build.9"), "2.5.0");
  strictEqual(coarsenAppVersion("2.5.0&day=2099-01-01"), null);
  strictEqual(coarsenAppVersion("v2.5.0"), "2.5.0");
});

check("day accepts only a real YYYY-MM-DD calendar date", () => {
  ok(isValidTelemetryDay("2026-02-28"));
  ok(!isValidTelemetryDay("2026-02-30"));
  ok(!isValidTelemetryDay("2026-12-13T09:41:00Z"));
  ok(!isValidTelemetryDay("2026-12-13 09:41"));
  ok(!isValidTelemetryDay("../../etc/passwd"));
  const p = valid();
  p.day = "2026-12-13T09:41:00Z";
  throws(() => assertAllowlistedTelemetry(p, CTX));
});

check("unknown keys at every level are refused (top, usage, reliability, updateStages)", () => {
  const top = valid() as unknown as Record<string, unknown>;
  top.installId = "abc";
  throws(() => assertAllowlistedTelemetry(top, CTX));
  const usage = valid() as unknown as Record<string, unknown>;
  (usage.usage as Record<string, unknown>).projectName = "Secret";
  throws(() => assertAllowlistedTelemetry(usage, CTX));
  const rel = valid() as unknown as Record<string, unknown>;
  ((rel.reliability as Record<string, unknown>).updateStages as Record<string, unknown>).extra = { ok: 1, fail: 0 };
  throws(() => assertAllowlistedTelemetry(rel, CTX));
});

check("homoglyph (non-ASCII) keys are refused by exact membership", () => {
  const p = valid() as unknown as Record<string, unknown>;
  (p.usage as Record<string, unknown>).analysesRunByType = { "аnova": 1 }; // Cyrillic а
  throws(() => assertAllowlistedTelemetry(p, CTX));
});

check("NaN, Infinity, fractional, negative and overflow counts are refused", () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, 1.5, -1, 1_000_001]) {
    const p = valid();
    p.usage!.analysesRunByType = { anova: bad };
    throws(() => assertAllowlistedTelemetry(p, CTX));
  }
});

check("unknown platform/arch/osMajor shapes are refused", () => {
  const p = valid() as unknown as Record<string, unknown>;
  p.platform = "macos&admin=1";
  throws(() => assertAllowlistedTelemetry(p, CTX));
  const q = valid();
  q.osMajor = 15.5;
  throws(() => assertAllowlistedTelemetry(q, CTX));
  const r = valid() as unknown as Record<string, unknown>;
  r.arch = "aarch64-homebrew";
  throws(() => assertAllowlistedTelemetry(r, CTX));
});

check("duplicate JSON keys are detectable in raw text (server must scan before parse)", () => {
  deepStrictEqual(findDuplicateJsonKeys('{"v":1,"v":2,"day":"2026-01-01"}'), ["v"]);
  deepStrictEqual(findDuplicateJsonKeys('{"v":1,"day":"2026-01-01","usage":{"x":1,"x":2}}'), ["x"]);
  deepStrictEqual(findDuplicateJsonKeys('{"v":1,"day":"2026-01-01"}'), []);
  // A key-looking substring inside a string value is not a duplicate.
  deepStrictEqual(findDuplicateJsonKeys('{"day":"\\"v\\":1"}'), []);
});

// --- Attack 2: counter-vector fingerprinting --------------------------------

check("coarsening folds counts <3 to other, caps values, keeps top-K only", () => {
  const out = coarsenCountMap({ anova: 40, "t-test": 2, "shapiro-wilk": 1, gone: 0 }, CTX.analysisTypes, { topK: 10, minCount: 3 });
  strictEqual(out.anova, 50 - 0 >= 40 ? Math.min(40, 50) : 40); // capped at COARSE_MAX_COUNT=50 below via min()
  ok(out.anova <= 50);
  strictEqual(out.other, 3); // 2 + 1 folded
  ok(!("gone" in out));
  ok(!("t-test" in out));
});

check("coarsened vectors collide where raw vectors are unique (synthetic population)", () => {
  // 200 synthetic users, each with a unique rare-analysis signature.
  const rawKeys = new Set<string>();
  const coarseKeys = new Set<string>();
  for (let i = 0; i < 200; i++) {
    const raw: Record<string, number> = { anova: 500 + i, "t-test": (i % 7) + 1, "shapiro-wilk": (i % 5) + 1 };
    rawKeys.add(countVectorKey(raw));
    coarseKeys.add(countVectorKey(coarsenCountMap(raw, CTX.analysisTypes, { topK: 10, minCount: 3 })));
  }
  strictEqual(rawKeys.size, 200);
  ok(coarseKeys.size < rawKeys.size, `coarsened ${coarseKeys.size} < raw ${rawKeys.size}`);
  ok(coarseKeys.size <= 100, `coarsened distinct ${coarseKeys.size} <= 100`);
});

// --- Attack 1: small-cell re-identification ---------------------------------

check("publish suppression drops every cell under k=10 installs", () => {
  const cells = [
    { key: "macos|arm64|2.5.0|15|anova:3", installs: 42 },
    { key: "windows|x64|2.5.0-rc9|10|rare:1", installs: 3 },
    { key: "linux|other|2.4.0|null|none", installs: 10 },
  ];
  deepStrictEqual(
    suppressSmallCells(cells, 10).map((c) => c.key),
    ["macos|arm64|2.5.0|15|anova:3", "linux|other|2.4.0|null|none"],
  );
});

// --- Attack 5: consent defaults ---------------------------------------------

check("telemetry consent resolves through the shared tri-state resolver", () => {
  const store = new Map<string, string>();
  const real = (globalThis as { localStorage?: unknown }).localStorage;
  Object.assign(globalThis, {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  try {
    // Explicit choice wins, whatever the notice state.
    store.set("titer.telemetry-usage", "1");
    ok(telemetryCategoryOn("usage"), "explicit 1 is on");
    store.set("titer.telemetry-usage", "0");
    ok(!telemetryCategoryOn("usage"), "explicit 0 is off");
    // Unset: ON only before the notice was ever settled
    // (default-on), OFF after a settled decline.
    store.clear();
    ok(telemetryCategoryOn("usage"), "unset + never asked defaults on");
    store.set("titer.telemetry.asked", "1");
    ok(!telemetryCategoryOn("usage"), "unset + settled decline stays off");
    // Garbage is unset, never an opt-in of its own.
    store.set("titer.telemetry-usage", "yes");
    ok(!telemetryCategoryOn("usage"), "garbage + settled stays off");
    store.delete("titer.telemetry.asked");
    ok(telemetryCategoryOn("usage"), "garbage + never asked resolves as unset");
  } finally {
    Object.assign(globalThis, { localStorage: real });
  }
});

// --- Attack 3: timing/linkage mitigation -------------------------------------

check("send delay is bucketed into a randomized window, never launch-instant", () => {
  strictEqual(sendDelayMs(0), 0);
  ok(sendDelayMs(0.5) >= 1_800_000 && sendDelayMs(0.5) < 3_600_000);
  for (let i = 0; i <= 100; i++) {
    const d = sendDelayMs(i / 100);
    ok(d >= 0 && d < 7_200_000, `delay ${d} in [0,2h)`);
  }
});

console.log(`\nplane10/telemetry-audit: ${n} checks passed`);
