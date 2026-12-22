/// <reference types="node" />
// Privacy pins for anonymous usage telemetry (Plane 10, Lane B):
// consent resolution and discard semantics, exact counters through
// the real record seams and the real project-store reducer, bucket
// boundaries, allowlist equality with the compile-time unions, and
// poison tests proving injected names/paths/free text/extra keys at
// every seam can never reach storage or a built rollup.
// Run standalone: node --import tsx tests/plane10/telemetry-usage.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  aiProviderClass,
  applyTelemetryEvents,
  buildSampleUsageRollup,
  buildUsageRollup,
  classifyExportFormat,
  classifyFileFormat,
  discardUsageCounters,
  localDayKey,
  mcpDistinctToolsBucket,
  observeTelemetryDispatch,
  pluginsEnabledBucket,
  readEnabledPluginsCount,
  readUsageAccumulator,
  recordAiChatProviderDay,
  recordAnalysisRun,
  recordExport,
  recordFlowUsed,
  recordGraphCreated,
  recordImport,
  recordMcpToolUsed,
  recordTableOpened,
  resetUsageAfterSuccessfulSend,
  setUsageTelemetryConsent,
  tableSizeBucket,
  telemetryEventsForAction,
  TELEMETRY_ANALYSIS_TYPES,
  TELEMETRY_GRAPH_TYPES,
  TELEMETRY_USAGE_STORAGE_KEY,
} from "../../src/lib/telemetry-usage";
import { loadTelemetryUsage, saveTelemetryUsage } from "../../src/lib/preferences";
import { makeInitialState, reducer, type Action } from "../../src/store/use-project-store";
import type { AnalysisResult } from "../../src/stats/types";
import type { ProjectNode } from "../../src/store/types";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../..");

// ── Storage harness (the checks.ts pattern) ────────────────────────────

function installStorage(initial?: Record<string, string>): Map<string, string> {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  return store;
}

function removeStorage(): void {
  delete (globalThis as { localStorage?: unknown }).localStorage;
}

function storedJson(store: Map<string, string>): string {
  return store.get(TELEMETRY_USAGE_STORAGE_KEY) ?? "";
}

// ── Declined under the old ask (settled, key absent): off, nothing
// accumulates, nothing builds ────────────────────────────────────────
{
  const store = installStorage();
  try {
    store.set("titer.telemetry.asked", "1");
    strictEqual(loadTelemetryUsage(), false, "declined usage stays OFF");
    recordAnalysisRun("anova");
    recordGraphCreated("individual");
    recordTableOpened(10);
    recordImport("data.csv");
    recordExport("csv");
    recordAiChatProviderDay("openai");
    recordMcpToolUsed("some-tool");
    recordFlowUsed();
    strictEqual(buildUsageRollup(), null, "consent off builds no rollup");
    strictEqual(store.has(TELEMETRY_USAGE_STORAGE_KEY), false, "consent off stores nothing");
  } finally {
    removeStorage();
  }
}

// ── Exact counters through the record seams ────────────────────────────
{
  const store = installStorage();
  try {
    setUsageTelemetryConsent(true);
    strictEqual(loadTelemetryUsage(), true);
    recordAnalysisRun("anova");
    recordAnalysisRun("anova");
    recordAnalysisRun("descriptive-statistics");
    recordGraphCreated("individual");
    recordGraphCreated("xy-scatter");
    recordGraphCreated("xy-scatter");
    recordImport("/Users/mansi/research/Assay Data.csv");
    recordImport("book.xlsx");
    recordImport("legacy.pzf");
    recordExport("prism");
    recordExport("csv");
    recordExport("txt"); // no bucket of its own -> other
    recordTableOpened(42);
    recordTableOpened(1500);
    recordAiChatProviderDay("ollama-local", new Date(2026, 0, 5, 9));
    recordAiChatProviderDay("ollama-local", new Date(2026, 0, 5, 18)); // same day: once
    recordAiChatProviderDay("anthropic", new Date(2026, 0, 5, 10));
    recordAiChatProviderDay("ollama-local", new Date(2026, 0, 6, 9)); // next day: again
    recordFlowUsed(new Date(2026, 0, 5, 12));
    recordFlowUsed(new Date(2026, 0, 5, 20)); // same day: once
    const rollup = buildUsageRollup({ pluginsEnabledCount: 0 });
    ok(rollup !== null, "consented counters build a rollup");
    deepStrictEqual(rollup.analysesRunByType, { anova: 2, "descriptive-statistics": 1 });
    deepStrictEqual(rollup.graphsCreatedByType, { individual: 1, "xy-scatter": 2 });
    deepStrictEqual(rollup.importsByFormat, { csv: 1, xlsx: 1, pzfx: 0, prism: 0, hlx: 0, pzf: 1, other: 0 });
    deepStrictEqual(rollup.exportsByFormat, { csv: 1, xlsx: 0, pzfx: 0, prism: 1, hlx: 0, pzf: 0, other: 1 });
    deepStrictEqual(rollup.tableSizeBuckets, {
      lt100: 1,
      b100_1k: 0,
      b1k_10k: 1,
      b10k_100k: 0,
      b100k_500k: 0,
      gt500k: 0,
    });
    deepStrictEqual(rollup.aiChatDaysByProviderClass, { anthropic: 1, openai: 0, google: 0, ollama: 2, other: 0 });
    strictEqual(rollup.mcpDistinctToolsBucket, "0");
    strictEqual(rollup.pluginsEnabledBucket, "0");
    strictEqual(rollup.flowJoUsedDays, 1);
    // The import path poisoned nothing: no name, path, or user in storage.
    const stored = storedJson(store);
    ok(!stored.includes("mansi"), "stored counters carry no user name");
    ok(!stored.includes("Assay"), "stored counters carry no file name");
    ok(!stored.includes("/Users"), "stored counters carry no path");
    // Reset after a successful send clears the queue.
    resetUsageAfterSuccessfulSend();
    strictEqual(buildUsageRollup(), null, "after send-reset the queue is empty");
  } finally {
    removeStorage();
  }
}

// ── Real store seams: reducer + observer, exact increments ─────────────
{
  const store = installStorage();
  try {
    setUsageTelemetryConsent(true);
    const rows150 = Array.from({ length: 150 }, () => ["x", "1"]);
    const table = {
      id: "t1",
      type: "table",
      name: "Assay",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "A"], rows: rows150 },
    } as unknown as ProjectNode;
    const analysis = {
      id: "a1",
      type: "analysis",
      name: "ANOVA",
      parentId: "t1",
      analysisType: "anova",
    } as unknown as ProjectNode;
    const flowSample = {
      id: "s1",
      type: "sample",
      name: "Sample",
      parentId: null,
    } as unknown as ProjectNode;
    const loadAction: Action = {
      type: "load",
      nodes: { t1: table, a1: analysis, s1: flowSample },
      rootOrder: ["t1", "s1"],
      childOrder: { t1: ["a1"] },
      activeNodeId: "t1",
      filePath: null,
    };
    let state = makeInitialState();
    applyTelemetryEvents(telemetryEventsForAction(loadAction, state));
    state = reducer(state, loadAction);
    const createGraph: Action = {
      type: "create",
      node: {
        id: "g1",
        type: "graph",
        name: "Scatter",
        parentId: "t1",
        graphType: "xy-scatter",
      } as unknown as ProjectNode,
    };
    applyTelemetryEvents(telemetryEventsForAction(createGraph, state));
    state = reducer(state, createGraph);
    const cacheAction: Action = {
      type: "cacheAnalysisResult",
      id: "a1",
      result: { testType: "anova" } as unknown as AnalysisResult,
    };
    applyTelemetryEvents(telemetryEventsForAction(cacheAction, state));
    state = reducer(state, cacheAction);
    // Undo/redo replays and type switches count nothing.
    deepStrictEqual(telemetryEventsForAction({ type: "undo" }, state), []);
    deepStrictEqual(telemetryEventsForAction({ type: "redo" }, state), []);
    deepStrictEqual(telemetryEventsForAction({ type: "changeGraphType", id: "g1", graphType: "pie" }, state), []);
    deepStrictEqual(telemetryEventsForAction({ type: "updateTable", id: "t1" }, state), []);
    deepStrictEqual(telemetryEventsForAction({ type: "applyWand" }, state), []);
    const rollup = buildUsageRollup({ pluginsEnabledCount: 1 });
    ok(rollup !== null);
    deepStrictEqual(rollup.analysesRunByType, { anova: 1 }, "one completed run counted once");
    deepStrictEqual(rollup.graphsCreatedByType, { "xy-scatter": 1 });
    strictEqual(rollup.tableSizeBuckets.b100_1k, 1, "150-row table opened in b100_1k");
    strictEqual(rollup.flowJoUsedDays, 1, "loaded flow sample marks FlowJo used");
    strictEqual(rollup.pluginsEnabledBucket, "1");
    const stored = storedJson(store);
    ok(!stored.includes("Assay"), "store seam leaks no table name");
    // applyToTab unwrapping: a cache landing in a named tab counts
    // against that tab's pre-state.
    discardUsageCounters();
    const tabs = { tabs: { tabA: state, tabB: makeInitialState() }, activeId: "tabA" };
    observeTelemetryDispatch(
      { type: "applyToTab", tabId: "tabB", action: { type: "cacheAnalysisResult", id: "a1" } },
      tabs,
    );
    strictEqual(buildUsageRollup({ pluginsEnabledCount: 0 })?.analysesRunByType.anova, undefined,
      "analysis absent in tabB pre-state counts nothing");
    observeTelemetryDispatch(
      { type: "applyToTab", tabId: "tabA", action: { type: "cacheAnalysisResult", id: "a1" } },
      tabs,
    );
    strictEqual(buildUsageRollup({ pluginsEnabledCount: 0 })?.analysesRunByType.anova, 1);
  } finally {
    removeStorage();
  }
}

// ── Poison: unknown keys/values at every seam are dropped ──────────────
{
  const store = installStorage();
  try {
    setUsageTelemetryConsent(true);
    recordAnalysisRun("anova\"); DROP TABLE users; -- /Users/mansi/secret");
    recordAnalysisRun("plugin:evil-plugin:evil-analysis");
    recordAnalysisRun("model gpt-secret prompted");
    recordGraphCreated("pie /Users/mansi/chart");
    recordGraphCreated(42);
    recordAiChatProviderDay("totally-unknown-provider");
    recordAiChatProviderDay("gpt-5-secret-model-name");
    recordMcpToolUsed("titer_list_tables /Users/mansi/secret-tool-arg");
    recordMcpToolUsed("titer_list_tables /Users/mansi/secret-tool-arg"); // same name: once
    recordImport("/Users/mansi/private notes.csv");
    recordExport("csv; rm -rf /Users/mansi");
    recordTableOpened("lots of rows in /Users/mansi/big.csv");
    const acc = readUsageAccumulator();
    deepStrictEqual(acc.analysesRunByType, {}, "poisoned analysis types dropped");
    deepStrictEqual(acc.graphsCreatedByType, {}, "poisoned graph types dropped");
    deepStrictEqual(acc.aiCountsByClass, {}, "unknown providers dropped, not counted as other");
    strictEqual(acc.mcpDistinctCount, 1, "one distinct MCP tool name counted");
    deepStrictEqual(acc.importsByFormat, { csv: 1 }, "path reduced to its format enum");
    deepStrictEqual(acc.exportsByFormat, { other: 1 }, "poisoned export format degrades to other");
    const stored = storedJson(store);
    for (const leak of ["mansi", "secret", "DROP", "gpt", "evil", "prompted", "/Users", "private notes", "list_tables"]) {
      ok(!stored.includes(leak), `stored counters contain no ${JSON.stringify(leak)}`);
    }
    const payloadText = JSON.stringify(buildUsageRollup({ pluginsEnabledCount: 0 }));
    for (const leak of ["mansi", "secret", "DROP", "gpt", "evil", "/Users", "list_tables"]) {
      ok(!payloadText.includes(leak), `built rollup contains no ${JSON.stringify(leak)}`);
    }
    // A hand-poisoned store is sanitized on read: extra keys vanish.
    store.set(
      TELEMETRY_USAGE_STORAGE_KEY,
      JSON.stringify({
        v: 1,
        analysesRunByType: { anova: 3, "evil-key /Users/mansi": 9, "free text prompt": 1 },
        graphsCreatedByType: { pie: 2 },
        importsByFormat: { csv: 1, "secret-format": 5 },
        exportsByFormat: {},
        tableSizeBuckets: { lt100: 1, huge: 4 },
        aiLastDayByClass: { openai: "2026-01-05", evil: "2026-01-05" },
        aiCountsByClass: { openai: 2, evil: 7 },
        mcpDistinctCount: 3,
        flowLastDay: "not-a-day",
        flowJoUsedDays: 4,
        extraTopLevel: "leak-me",
      }),
    );
    const clean = buildUsageRollup({ pluginsEnabledCount: 0 });
    ok(clean !== null);
    deepStrictEqual(clean.analysesRunByType, { anova: 3 });
    deepStrictEqual(clean.graphsCreatedByType, { pie: 2 });
    deepStrictEqual(clean.importsByFormat, { csv: 1, xlsx: 0, pzfx: 0, prism: 0, hlx: 0, pzf: 0, other: 0 });
    deepStrictEqual(clean.aiChatDaysByProviderClass, { anthropic: 0, openai: 2, google: 0, ollama: 0, other: 0 });
    ok(!JSON.stringify(clean).includes("leak-me"), "poisoned extra top-level key dropped");
    ok(!JSON.stringify(clean).includes("mansi"), "poisoned map key dropped");
  } finally {
    removeStorage();
  }
}

// ── Buckets, classifiers, provider classes (exact boundaries) ───────────
{
  strictEqual(tableSizeBucket(0), "lt100");
  strictEqual(tableSizeBucket(99), "lt100");
  strictEqual(tableSizeBucket(100), "b100_1k");
  strictEqual(tableSizeBucket(999), "b100_1k");
  strictEqual(tableSizeBucket(1000), "b1k_10k");
  strictEqual(tableSizeBucket(9999), "b1k_10k");
  strictEqual(tableSizeBucket(10000), "b10k_100k");
  strictEqual(tableSizeBucket(99999), "b10k_100k");
  strictEqual(tableSizeBucket(100000), "b100k_500k");
  strictEqual(tableSizeBucket(499999), "b100k_500k");
  strictEqual(tableSizeBucket(500000), "gt500k");
  strictEqual(tableSizeBucket(Number.NaN), "lt100");
  strictEqual(tableSizeBucket(-50), "lt100");
  strictEqual(tableSizeBucket("1500"), "lt100");
  strictEqual(mcpDistinctToolsBucket(0), "0");
  strictEqual(mcpDistinctToolsBucket(1), "1-5");
  strictEqual(mcpDistinctToolsBucket(5), "1-5");
  strictEqual(mcpDistinctToolsBucket(6), "6-20");
  strictEqual(mcpDistinctToolsBucket(20), "6-20");
  strictEqual(mcpDistinctToolsBucket(21), "21+");
  strictEqual(pluginsEnabledBucket(0), "0");
  strictEqual(pluginsEnabledBucket(1), "1");
  strictEqual(pluginsEnabledBucket(2), "2-5");
  strictEqual(pluginsEnabledBucket(5), "2-5");
  strictEqual(pluginsEnabledBucket(6), "6+");
  strictEqual(aiProviderClass("anthropic"), "anthropic");
  strictEqual(aiProviderClass("openai"), "openai");
  strictEqual(aiProviderClass("gemini"), "google");
  strictEqual(aiProviderClass("ollama-local"), "ollama");
  strictEqual(aiProviderClass("muse"), "other");
  strictEqual(aiProviderClass("custom-openai"), "other");
  strictEqual(aiProviderClass("deepseek"), "other");
  strictEqual(aiProviderClass("gpt-5-secret"), null);
  strictEqual(aiProviderClass(""), null);
  strictEqual(aiProviderClass(42), null);
  strictEqual(aiProviderClass(null), null);
  strictEqual(classifyFileFormat("/Users/mansi/Data.XLSX"), "xlsx");
  strictEqual(classifyFileFormat("C:\\lab\\assay.pzfx"), "pzfx");
  strictEqual(classifyFileFormat("old.PZF"), "pzf");
  strictEqual(classifyFileFormat("proj.pzt"), "hlx");
  strictEqual(classifyFileFormat("proj.hlx"), "hlx");
  strictEqual(classifyFileFormat("data.tsv"), "other");
  strictEqual(classifyFileFormat("no-extension"), "other");
  strictEqual(classifyFileFormat("dir.with.dots/file"), "other");
  strictEqual(classifyFileFormat(42), "other");
  strictEqual(classifyExportFormat("csv"), "csv");
  strictEqual(classifyExportFormat("HLX"), "hlx");
  strictEqual(classifyExportFormat("png"), "other");
  strictEqual(classifyExportFormat("txt"), "other");
  strictEqual(classifyExportFormat(null), "other");
  strictEqual(localDayKey(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  // Sample rollup (Lane D's preview source) is fully shaped.
  const sample = buildSampleUsageRollup();
  deepStrictEqual(Object.keys(sample.importsByFormat).sort(), ["csv", "hlx", "other", "prism", "pzf", "pzfx", "xlsx"]);
  deepStrictEqual(Object.keys(sample.tableSizeBuckets).sort(), [
    "b100_1k",
    "b100k_500k",
    "b10k_100k",
    "b1k_10k",
    "gt500k",
    "lt100",
  ]);
  strictEqual(sample.mcpDistinctToolsBucket, "1-5");
  strictEqual(sample.pluginsEnabledBucket, "2-5");
}

// ── Allowlists equal the compile-time unions, member for member ─────────
{
  const unionMembers = (file: string, typeName: string): string[] => {
    const source = readFileSync(resolve(repoRoot, file), "utf8");
    const start = source.indexOf(`export type ${typeName} =`);
    ok(start >= 0, `${file} declares ${typeName}`);
    const end = source.indexOf(";", start);
    return [...source.slice(start, end).matchAll(/"([^"]+)"/g)].map((m) => m[1]!);
  };
  deepStrictEqual(
    [...TELEMETRY_ANALYSIS_TYPES],
    unionMembers("src/stats/types.ts", "AnalysisType"),
    "analysis allowlist equals the AnalysisType union",
  );
  deepStrictEqual(
    [...TELEMETRY_GRAPH_TYPES],
    unionMembers("src/store/types.ts", "GraphType"),
    "graph allowlist equals the GraphType union",
  );
  strictEqual(TELEMETRY_ANALYSIS_TYPES.length, 64);
  const marketplaceSource = readFileSync(resolve(repoRoot, "src/marketplace/store.ts"), "utf8");
  ok(
    marketplaceSource.includes('"titer.marketplace.installed.v1"'),
    "marketplace installed-records key matches the reader's key",
  );
}

// ── Consent-off discards queued data (both doors) ───────────────────────
{
  const store = installStorage();
  try {
    setUsageTelemetryConsent(true);
    recordAnalysisRun("anova");
    ok(buildUsageRollup() !== null);
    setUsageTelemetryConsent(false);
    strictEqual(store.has(TELEMETRY_USAGE_STORAGE_KEY), false, "toggle-off discards immediately");
    strictEqual(buildUsageRollup(), null);
    // Re-consent starts empty; the raw preference door discards at build.
    setUsageTelemetryConsent(true);
    recordAnalysisRun("anova");
    saveTelemetryUsage(false); // bypasses the discard helper on purpose
    strictEqual(buildUsageRollup(), null, "build-time consent check refuses");
    strictEqual(store.has(TELEMETRY_USAGE_STORAGE_KEY), false, "build-time refusal discards");
  } finally {
    removeStorage();
  }
}

// ── Plugins count from persisted marketplace records ────────────────────
{
  const store = installStorage({
    "titer.marketplace.installed.v1": JSON.stringify([
      { id: "a", status: "enabled" },
      { id: "b", status: "disabled" },
      { id: "c", status: "enabled" },
      { id: "secret-plugin", status: "pending-review" },
    ]),
  });
  try {
    strictEqual(readEnabledPluginsCount(), 2);
    setUsageTelemetryConsent(true);
    recordTableOpened(5);
    const rollup = buildUsageRollup();
    strictEqual(rollup?.pluginsEnabledBucket, "2-5");
    ok(!JSON.stringify(rollup).includes("secret-plugin"), "plugin ids never reach a rollup");
    store.set("titer.marketplace.installed.v1", "not json");
    strictEqual(readEnabledPluginsCount(), null, "unreadable records give no count");
    strictEqual(buildUsageRollup()?.pluginsEnabledBucket, undefined, "unknown count omits the bucket");
  } finally {
    removeStorage();
  }
}

// ── Fail-silent: throwing storage never breaks the product path ─────────
{
  const exploding = {
    getItem: (_k: string): string | null => {
      throw new Error("storage exploded");
    },
    setItem: (_k: string, _v: string): void => {
      throw new Error("storage exploded");
    },
    removeItem: (_k: string): void => {
      throw new Error("storage exploded");
    },
  };
  (globalThis as { localStorage?: unknown }).localStorage = exploding;
  try {
    // None of these may throw — the product action must still succeed.
    recordAnalysisRun("anova");
    recordGraphCreated("individual");
    recordTableOpened(10);
    recordImport("data.csv");
    recordExport("csv");
    recordAiChatProviderDay("openai");
    recordMcpToolUsed("some-tool");
    recordFlowUsed();
    setUsageTelemetryConsent(true);
    setUsageTelemetryConsent(false);
    discardUsageCounters();
    strictEqual(buildUsageRollup(), null);
    strictEqual(readEnabledPluginsCount(), null);
    applyTelemetryEvents([{ kind: "analysis", analysisType: "anova" }, { kind: "flow" }]);
    observeTelemetryDispatch({ type: "cacheAnalysisResult", id: "a1" }, null);
    ok(true, "throwing storage stayed silent through every seam");
  } finally {
    removeStorage();
  }
  // No storage at all (the Node test env): still silent.
  recordAnalysisRun("anova");
  strictEqual(buildUsageRollup(), null);
}

console.log("plane10/telemetry-usage: all pins passed");
