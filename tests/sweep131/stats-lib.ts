/// <reference types="node" />
// Sweep 131 lane A pins (stats/lib): anova contrasts, telemetry
// flush/session/queue/consent/ingest/audit, materialize bounds, pzfx
// pre-scan, dataset-manager graph sets, bucket boundary, provider
// class, pzfx-write date X, transform sentence, release-verify
// version boundary. Standalone:
//   node --import tsx tests/sweep131/stats-lib.ts
import { readFileSync } from "node:fs";
import { ok, strictEqual, deepStrictEqual } from "node:assert/strict";

const store = new Map<string, string>();
let failSetFor: string | null = null;
Object.assign(globalThis, {
  localStorage: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (k === failSetFor) throw new Error("quota");
      store.set(k, v);
    },
    removeItem: (k: string) => void store.delete(k),
  },
});

import { enqueueTelemetryPayload, loadTelemetryQueue, loadTelemetryLastSentDay, markTelemetryDaySent, tableSizeBucketForRows, type TelemetryPayload } from "../../src/lib/telemetry-schema";
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";
import { beginTelemetrySession, peekReliabilityState } from "../../src/lib/telemetry-reliability";
import { loadTelemetryConsent, setTelemetryConsent } from "../../src/lib/telemetry-consent";
import { rankedCountsView, validateTelemetryPayload, type AggregateCell } from "../../src/lib/telemetry-ingest";
import { assertAllowlistedTelemetry } from "../../src/lib/telemetry-audit";
import { aiProviderClass, readUsageAccumulator, recordAnalysisRun } from "../../src/lib/telemetry-usage";
import { materializeConverted, materializeFractionsOfTotal, materializeNormalized } from "../../src/lib/materialize-result";
import { parsePzfx, MAX_PZFX_VALUES } from "../../src/lib/pzfx";
import { graphsShowingDataSet } from "../../src/lib/dataset-manager";
import { transformSentence } from "../../src/lib/transform";
import { verifyChannelManifest } from "../../src/lib/release-verify";

let pass = 0;
let fail = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  store.clear();
  failSetFor = null;
  try {
    await fn();
    pass++;
    console.log(`ok - ${name}`);
  } catch (err) {
    fail++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
};
const src = (rel: string) => readFileSync(new URL(`../../src/${rel}`, import.meta.url), "utf8");
const payload = (day: string): TelemetryPayload =>
  ({ v: 1, day, platform: "macos", arch: "arm64", appVersion: "2.6.2", osMajor: 15, usage: { analysesRunByType: { anova: 1 } } }) as TelemetryPayload;

// 1. anova dm: divide by sc before differencing (R code string; source pin)
await check("1 anova summary dm divides before differencing", () => {
  const s = src("stats/column/anova.ts");
  ok(s.includes('dm<-outer(mr/sc,mr/sc,"-")'), "dm outer(mr/sc,mr/sc)");
  ok(!s.includes("(x-mr[1])-(y-mr[1])"), "no mr[1] reference");
});

// 2+4. flush: post-send reset dropped; designated window + single-flight
await check("2 flush keeps counters recorded during POST", async () => {
  store.set("titer.telemetry.asked", "1"); // notice settled (sweep 163)
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  const outcome = await flushTelemetryQueue({
    today: "2026-12-16",
    post: async () => {
      recordAnalysisRun("correlation"); // recorded while POST in flight
      return true;
    },
  });
  strictEqual(outcome, "sent");
  strictEqual(readUsageAccumulator().analysesRunByType["correlation"], 1, "in-flight count survives");
  strictEqual(readUsageAccumulator().analysesRunByType["anova"], undefined, "sent count drained at enqueue");
});
await check("4 flush: non-first window does not POST; concurrent calls single-flight", async () => {
  store.set("titer.telemetry.asked", "1"); // notice settled (sweep 163)
  setTelemetryConsent("usage", true);
  recordAnalysisRun("anova");
  let posts = 0;
  const post = async () => {
    posts++;
    await new Promise((r) => setTimeout(r, 10));
    return true;
  };
  strictEqual(await flushTelemetryQueue({ today: "2026-12-16", post, windowLabel: "project-2" }), "idle");
  strictEqual(posts, 0, "project-2 never posts");
  const [a, b] = await Promise.all([
    flushTelemetryQueue({ today: "2026-12-16", post, windowLabel: "project-1" }),
    flushTelemetryQueue({ today: "2026-12-16", post, windowLabel: "project-1" }),
  ]);
  strictEqual(a, "sent");
  strictEqual(b, "sent");
  strictEqual(posts, 1, "one POST for concurrent flushes");
});

// 3. reliability session counting gated to first window
await check("3 beginTelemetrySession counts only project-1", () => {
  setTelemetryConsent("reliability", true);
  const when = new Date(2026, 11, 15, 10, 0, 0);
  beginTelemetrySession(when, "project-1");
  beginTelemetrySession(when, "project-2");
  beginTelemetrySession(when, "project-3");
  const days = peekReliabilityState().days;
  strictEqual(days["2026-12-15"]?.sessionsStarted, 1, "one session");
  strictEqual(days["2026-12-15"]?.crashes ?? 0, 0, "no phantom crash per window");
});

// 5. queue order / lastSentDay monotonic
await check("5 queue sorts by day, refuses day<=lastSentDay, lastSentDay never regresses", () => {
  ok(enqueueTelemetryPayload(payload("2026-12-15")));
  ok(enqueueTelemetryPayload(payload("2026-12-13")));
  deepStrictEqual(loadTelemetryQueue().map((p) => p.day), ["2026-12-13", "2026-12-15"]);
  markTelemetryDaySent("2026-12-15");
  strictEqual(loadTelemetryLastSentDay(), "2026-12-15");
  markTelemetryDaySent("2026-12-13");
  strictEqual(loadTelemetryLastSentDay(), "2026-12-15", "no regression");
  strictEqual(enqueueTelemetryPayload(payload("2026-12-14")), false, "day before lastSent refused");
  strictEqual(enqueueTelemetryPayload(payload("2026-12-15")), false, "day == lastSent refused");
});

// 6+13. materialize bounds + extras uniquify
await check("6 materialize validates sourceIndex/sourceRows and caps", () => {
  const t = materializeNormalized({
    column: "A", method: "m", reference: 0, asPercent: false, referenceDescription: "",
    sourceRows: 1e12,
    rows: [
      { row: "r1", original: 1, normalized: 1, sourceIndex: 1e12 },
      { row: "r2", original: 2, normalized: 2, sourceIndex: -3 },
      { row: "r3", original: 3, normalized: 3, sourceIndex: 1.5 },
    ],
  } as never);
  ok(t.table.rows.length <= 1_000_000, `capped, got ${t.table.rows.length}`);
  strictEqual(t.table.rows.length, 1_000_000, "sourceRows clamped to cap");
  const c = materializeConverted({
    column: "A", fromUnit: "M", toUnit: "mM", sourceRows: -5,
    values: [{ row: 1e12, converted: 1 }, { row: 2, converted: 2 }, { row: 0, converted: 3 }],
  } as never);
  strictEqual(c.table.rows.length, 2, "converted bounded by valid rows");
});
await check("13 fractions extras uniquify against base headers", () => {
  const t = materializeFractionsOfTotal({
    column: "A (row)", total: 1, format: "fraction", ci: "none",
    rows: [{ row: "r1", value: 0.5, rowValue: 0.5, grandValue: 0.25, sourceIndex: 0 }],
  } as never);
  strictEqual(new Set(t.table.columns).size, t.table.columns.length, `unique headers: ${t.table.columns}`);
});

// 7. pzfx pre-scan: misc marker in attribute value cannot hide values
await check("7 pzfx attribute misc marker does not bypass value cap", () => {
  const many = "<d>1</d>".repeat(MAX_PZFX_VALUES + 5);
  const text = `<GraphPadPrismFile><Table a="<!--">${many}--></Table></GraphPadPrismFile>`;
  const r = parsePzfx(text);
  ok(r.issues.some((i) => i.severity === "error"), "oversized refused despite attribute comment marker");
  const small = parsePzfx(`<GraphPadPrismFile><Table a="<!-- <d>9</d> -->"><Column><Subcolumn><d>1</d></Subcolumn></Column></Table></GraphPadPrismFile>`);
  ok(!small.issues.some((i) => /too large|limit|exceed/i.test(i.message)), "small file not refused");
});

// 8. graphsShowingDataSet mirrors column-picking types
await check("8 graphsShowingDataSet: bubble/CIF/histogram/volcano/ROC pick subsets", () => {
  const data = { columns: ["", "A", "B", "C", "D"], rows: [["r", "1", "2", "3", "4"]] };
  const nodes = {
    t: { type: "table", tableType: "multiple", data },
    bubble: { type: "graph", graphType: "bubble-plot", graphOptions: { xVariable: "A", yVariable: "B", bubbleSizeVariable: "C" } },
    cif: { type: "graph", graphType: "competing-risks-cif", graphOptions: { crTimeVariable: "A", crStatusVariable: "B" } },
    hist: { type: "graph", graphType: "histogram", graphOptions: { xVariable: "A" } },
    volc: { type: "graph", graphType: "volcano", graphOptions: { volcanoX: "A", volcanoY: "B" } },
    plain: { type: "graph", graphType: "heatmap", graphOptions: {} },
  } as never;
  const order = { t: ["bubble", "cif", "hist", "volc", "plain"] };
  deepStrictEqual(graphsShowingDataSet(nodes, order, "t", "D"), ["plain"], "D only in all-sets heatmap");
  deepStrictEqual(graphsShowingDataSet(nodes, order, "t", "A"), ["bubble", "cif", "hist", "volc", "plain"], "A in all");
});

// 9. consent OFF persist failure leaves OFF
await check("9 consent OFF write failure reads OFF (session override)", () => {
  setTelemetryConsent("usage", true);
  strictEqual(loadTelemetryConsent().usage, true);
  failSetFor = "titer.telemetry-usage";
  setTelemetryConsent("usage", false);
  strictEqual(loadTelemetryConsent().usage, false, "off despite setItem throwing");
  failSetFor = null;
  setTelemetryConsent("usage", true); // verified write clears the override
});

// 10+12. ingest empty + ranked per-key backing
await check("10 ingest rejects empty payload", () => {
  const base = { v: 1, day: "2026-12-15", platform: "macos", arch: "arm64", appVersion: "2.6.2", osMajor: 15 };
  strictEqual(validateTelemetryPayload(base).ok, false, "no rollup");
  strictEqual(validateTelemetryPayload({ ...base, usage: {} }).ok, false, "empty usage");
  strictEqual(validateTelemetryPayload({ ...base, usage: { analysesRunByType: {} } }).ok, false, "empty map");
  strictEqual(validateTelemetryPayload({ ...base, usage: { analysesRunByType: { anova: 1 } } }).ok, true, "real rollup ok");
});
await check("12 rankedCountsView suppression backing is per-key", () => {
  const cell = (installs: number, m: Record<string, number>): AggregateCell =>
    ({ day: "2026-12-15", appVersion: "2.6.2", platform: "macos", arch: "arm64", osMajor: 15, installs, usage: {}, reliability: {}, m }) as never;
  const cells = [cell(50, { common: 5 }), cell(2, { rare: 1 })];
  const view = rankedCountsView(cells, (c) => (c as never as { m: Record<string, number> }).m);
  strictEqual(view.find((r) => r.key === "common")?.count, 5, "common backed by 50");
  strictEqual(view.find((r) => r.key === "rare")?.count, null, "rare backed by 2 suppressed");
});

// 11. audit largeOpen extra segment
await check("11 audit largeOpenBuckets key must have exactly 2 parts", () => {
  const s = src("lib/telemetry-audit.ts");
  ok(s.includes("parts.length !== 2"), "exactly-2-parts check present");
  void assertAllowlistedTelemetry;
});

// 14+15. bucket boundary + prototype keys
await check("14 500k bucket boundary unified (<500000)", () => {
  strictEqual(tableSizeBucketForRows(499_999), "b100k_500k");
  strictEqual(tableSizeBucketForRows(500_000), "gt500k");
});
await check("15 aiProviderClass rejects prototype keys", () => {
  strictEqual(aiProviderClass("constructor"), null);
  strictEqual(aiProviderClass("toString"), null);
  strictEqual(aiProviderClass("anthropic"), "anthropic");
});

// 16. pzfx-write date X always named (source pin; writer needs a project)
await check("16 pzfx-write always names date/elapsed X format", () => {
  const s = src("lib/pzfx-write.ts");
  ok(s.includes('"its date X format"'), "date format named");
});

// 17. transform unknown sentence
await check("17 transformSentence unknown kind reads cleanly", () => {
  const s = transformSentence({ kind: "future-kind" } as never, "column" as never, "Table 1");
  ok(s.includes("by a transform this version doesn't know"), s);
  ok(!s.includes(": a transform"), s);
});

// 18. release-verify version boundary
await check("18 release-verify Titer-2.6.1 does not match 2.6.10 asset", () => {
  const sha = "a".repeat(64);
  const manifest = {
    version: "2.6.1", build: 74,
    update: { url: "https://titer.smitpatel.net/Titer-2.6.10-mac.zip", sha256: sha, size: 1 },
    full: { url: "https://titer.smitpatel.net/Titer-2.6.1.dmg", sha256: sha, size: 1 },
  } as never;
  const issues = verifyChannelManifest(manifest, { version: "2.6.1", build: 74 });
  ok(issues.some((i) => i.includes("does not name version 2.6.1")), JSON.stringify(issues));
  const good = { ...(manifest as object), update: { url: "https://titer.smitpatel.net/Titer-2.6.1-mac.zip", sha256: sha, size: 1 } } as never;
  deepStrictEqual(verifyChannelManifest(good, { version: "2.6.1", build: 74 }), []);
});

console.log(`\nsweep131 stats-lib: ${pass} pass, ${fail} fail`);
if (fail) process.exit(1);
