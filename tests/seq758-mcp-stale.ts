/// <reference types="node" />
// Seq 758 — MCP run-analysis must never publish/cache a stale outcome.
// Companion to tests/equiv/l5-stale.ts (route classification); this file
// pins the edge cases: frozen mid-run, perpetual mutation cap, plugin
// path, edit during publish, unrelated edit (no spurious rerun).
// Run: node --import tsx tests/seq758-mcp-stale.ts
import assert from "node:assert/strict";
import { executeRunAnalysis } from "../src/store/mcp-dispatch-analyses";
import type { JobDeps } from "../src/store/mcp-dispatch-types";

type Data = { columns: string[]; rows: (string | null)[][] };
const mkData = (v: string): Data => ({ columns: ["Title", "X", "Y1"], rows: [["a", "1", v]] });
const fp = (d: Data) => Number(d.rows[0]![2]);

interface Harness {
  deps: JobDeps;
  published: number[];
  cached: number[];
  calls: number;
  setData: (d: Data) => void;
  freeze: () => void;
}

function harness(opts: {
  plugin?: boolean;
  onRun?: (h: Harness, call: number) => void;
  onPublish?: (h: Harness, call: number) => void;
}): Harness {
  let data = mkData("1");
  let frozen = false;
  // Sweep 129 M3: params identity is part of freshness — the real
  // store keeps the node object until an edit, so the harness must
  // too (a fresh {} per getState would read as a perpetual edit).
  const stableParams = {};
  const stablePluginParams = {};
  const h: Harness = {
    published: [],
    cached: [],
    calls: 0,
    setData: (d) => { data = d; },
    freeze: () => { frozen = true; },
    deps: null as unknown as JobDeps,
  };
  const outcome = (d: Data) => ({ testType: "nonlinear-regression", stats: [{ label: "fp", value: fp(d) }], groups: [], notes: "" });
  h.deps = {
    getState: () => ({
      nodes: {
        table_1: { id: "table_1", type: "table", name: "T", tableType: "xy", data },
        analysis_1: {
          id: "analysis_1", type: "analysis", name: "A", parentId: "table_1",
          analysisType: "nonlinear-regression", analysisParams: stableParams,
          ...(opts.plugin ? { pluginAnalysisId: "plugin:x:y", pluginAnalysisParams: stablePluginParams } : {}),
          ...(frozen ? { frozen: true } : {}),
        },
      },
      rootOrder: ["table_1"], childOrder: {}, activeNodeId: null, filePath: null, isDirty: false, revision: 0,
    }) as never,
    cacheAnalysisResult: (_id, r) => { h.cached.push((r as { stats: { value: number }[] }).stats[0]!.value); },
    publishResult: (_id, o) => {
      h.published.push((o as { stats: { value: number }[] }).stats[0]!.value);
      opts.onPublish?.(h, h.published.length);
    },
    run: (async (_t: unknown, d: Data) => { h.calls++; const o = outcome(d); opts.onRun?.(h, h.calls); return o; }) as never,
    runPluginAnalysis: (async (_id: string, d: Data) => { h.calls++; const o = outcome(d); opts.onRun?.(h, h.calls); return o; }) as never,
    isJobCancelled: () => false,
  };
  return h;
}

const job = { job_id: "j1", project_id: "p1", action: "run-analysis", args: { analysis_id: "analysis_1" }, status: "running" } as never;
let passed = 0;
async function test(name: string, fn: () => Promise<void>) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

await test("frozen mid-run: throws, frozen result untouched (no publish/cache)", async () => {
  const h = harness({ onRun: (hh) => hh.freeze() });
  await assert.rejects(() => executeRunAnalysis(job, h.deps), /frozen while it ran/);
  assert.deepEqual(h.published, []); assert.deepEqual(h.cached, []);
});

await test("perpetual mutation: bounded at 4 attempts, nothing published/cached", async () => {
  const h = harness({ onRun: (hh, n) => hh.setData(mkData(String(n + 1))) });
  await assert.rejects(() => executeRunAnalysis(job, h.deps), /kept changing while it ran \(4 attempts\)/);
  assert.equal(h.calls, 4); assert.deepEqual(h.published, []); assert.deepEqual(h.cached, []);
});

await test("plugin path: stale outcome reruns, only fresh published/cached", async () => {
  const h = harness({ plugin: true, onRun: (hh, n) => { if (n === 1) hh.setData(mkData("2")); } });
  const done = await executeRunAnalysis(job, h.deps);
  assert.equal((done.result as { stats: { value: number }[] }).stats[0]!.value, 2);
  assert.deepEqual(h.published, [2]); assert.deepEqual(h.cached, [2]); assert.equal(h.calls, 2);
});

await test("edit during publish: rerun republishes fresh, cache holds only fresh", async () => {
  const h = harness({ onPublish: (hh, n) => { if (n === 1) hh.setData(mkData("3")); } });
  const done = await executeRunAnalysis(job, h.deps);
  assert.equal((done.result as { stats: { value: number }[] }).stats[0]!.value, 3);
  assert.deepEqual(h.published, [1, 3]); assert.deepEqual(h.cached, [3]);
});

await test("no mutation: single run, publish+cache once", async () => {
  const h = harness({});
  await executeRunAnalysis(job, h.deps);
  assert.equal(h.calls, 1); assert.deepEqual(h.published, [1]); assert.deepEqual(h.cached, [1]);
});

console.log(`seq758: ${passed}/5 passed`);
