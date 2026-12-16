/// <reference types="node" />
// Sweep 129 store/UI lane pins: M1 hidden row titles, M2 production
// WorkflowHost readTableData, M3 MCP publish withdraw + params/info
// freshness, L2 thumbnail pending, L4 no-op store actions.
// UI-surface pins (L1/L3/L6/L7) live in tests/ui/sweep129-store-ui.spec.ts.
// Run: node --import tsx tests/sweep129-store-ui.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gridMenu } from "../src/views/tables/grid-menu";
import { sortRowsByColumn } from "../src/views/tables/table-data";
import { createProductionWorkflowHost, type WorkflowHostDeps } from "../src/store/workflow-host";
import { runWorkflow } from "../src/workflows";
import type { Workflow } from "../src/workflows/types";
import { executeRunAnalysis } from "../src/store/mcp-dispatch-analyses";
import type { JobDeps } from "../src/store/mcp-dispatch-types";
import { createThumbnailCache } from "../src/lib/navigator-zoom";
import { makeInitialState, reducer } from "../src/store/use-project-store";
import type { ProjectNode, TableData } from "../src/store/types";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}

const XY: TableData = {
  columns: ["Title", "X", "Y1"],
  rows: [
    ["a", "1", "2"],
    ["", "", ""],
    ["b", "2", "4"],
  ],
};

// ── M1: hidden row titles unhide from the row-number gutter ──────────
await test("M1: row-zone menu carries Show Row Titles and unhides", () => {
  const data: TableData = { ...XY, hideRowTitles: true };
  let next: TableData | undefined;
  const items = gridMenu({
    data,
    type: "xy",
    zone: "row",
    range: { r0: 0, r1: 0, c0: 0, c1: 0 },
    update: (n) => {
      next = n;
    },
    rename: () => {},
    renameGroup: () => {},
    createSeries: () => {},
    pasteNames: () => {},
    showGroups: () => {},
    showDataSets: () => {},
    pasteLink: () => {},
    refreshLink: () => {},
    breakLink: () => {},
  });
  const item = items.find((i) => "text" in i && i.text === "Show Row Titles");
  assert.ok(item && "action" in item, "row gutter menu offers the toggle");
  assert.equal("checked" in item ? item.checked : undefined, false, "unchecked while hidden");
  item.action?.("Show Row Titles");
  assert.equal(next?.hideRowTitles, undefined, "action unhides");
});

// ── M2: production host verification surface ─────────────────────────
function hostDeps(opts: {
  frozen?: boolean;
  transformOnWrite?: boolean;
  onRunAnalysis?: (nodes: Map<string, ProjectNode>) => void;
}): { deps: WorkflowHostDeps; nodes: Map<string, ProjectNode> } {
  const nodes = new Map<string, ProjectNode>();
  let seq = 0;
  const deps: WorkflowHostDeps = {
    createTableWithData: (tableType, data, name) => {
      const id = `table_${++seq}`;
      nodes.set(id, {
        id,
        type: "table",
        name,
        parentId: null,
        tableType,
        data,
        ...(opts.frozen ? { frozen: true } : {}),
      });
      return id;
    },
    getNode: (id) => nodes.get(id),
    updateTable: (id, data) => {
      const node = nodes.get(id);
      // The real reducer refuses a frozen table; its update funnel may
      // store a recomputed copy rather than the object it was handed.
      if (!node || node.frozen) return;
      nodes.set(id, { ...node, data: opts.transformOnWrite ? { ...data } : data });
    },
    createAnalysis: (parentId, analysisType, params) => {
      const id = `analysis_${++seq}`;
      nodes.set(id, { id, type: "analysis", name: "A", parentId, analysisType, analysisParams: params });
      return id;
    },
    renameNode: () => {},
    createGraph: () => `graph_${++seq}`,
    createFigure: () => `figure_${++seq}`,
    updateFigure: () => {},
    runAnalysis: async () => {
      opts.onRunAnalysis?.(nodes);
      return { testType: "x", stats: [], groups: [], notes: "" } as never;
    },
  };
  return { deps, nodes };
}

const CLEAN_WF: Workflow = {
  id: "w129c",
  name: "clean",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate.csv" },
    { kind: "clean", id: "s2", table: { source: "import-step", stepId: "s1" }, ops: [{ op: "drop-empty-rows" }] },
  ],
};
const ANALYZE_WF: Workflow = {
  id: "w129a",
  name: "analyze",
  steps: [
    { kind: "import", id: "s1", tableType: "xy", sourceName: "plate.csv" },
    {
      kind: "analyze",
      id: "s2",
      table: { source: "import-step", stepId: "s1" },
      analysisType: "compare-two-groups",
      params: { sets: ["Y1"], paired: false } as never,
    },
  ],
};

await test("M2: production host clean on a frozen table fails the step", async () => {
  const { deps } = hostDeps({ frozen: true });
  const report = await runWorkflow(CLEAN_WF, createProductionWorkflowHost(deps), { inputs: [XY] });
  assert.equal(report.steps.find((s) => s.stepId === "s2")?.status, "failed");
});

await test("M2: production host clean succeeds when the store stores a recomputed copy", async () => {
  const { deps, nodes } = hostDeps({ transformOnWrite: true });
  const wf: Workflow = { ...CLEAN_WF, steps: [...CLEAN_WF.steps, { ...ANALYZE_WF.steps[1], id: "s3" }] };
  const report = await runWorkflow(wf, createProductionWorkflowHost(deps), { inputs: [XY] });
  assert.equal(report.steps.find((s) => s.stepId === "s2")?.status, "succeeded", JSON.stringify(report.flags));
  // The analyze step after it must not false-stale on the copy either.
  assert.equal(report.steps.find((s) => s.stepId === "s3")?.status, "succeeded", JSON.stringify(report.flags));
  assert.equal([...nodes.values()].find((n) => n.type === "table")?.data?.rows.length, 2);
});

await test("M2: production host mid-run edit fails the analyze step", async () => {
  const { deps } = hostDeps({
    onRunAnalysis: (nodes) => {
      const table = [...nodes.values()].find((n) => n.type === "table")!;
      nodes.set(table.id, { ...table, data: { ...XY, rows: [["z", "9", "9"]] } });
    },
  });
  const report = await runWorkflow(ANALYZE_WF, createProductionWorkflowHost(deps), { inputs: [XY] });
  const s2 = report.steps.find((s) => s.stepId === "s2");
  assert.equal(s2?.status, "failed");
  assert.match(s2?.message ?? "", /changed while the analysis was running/);
});

// ── M3: publish withdraw + params/info freshness ─────────────────────
type Data = { columns: string[]; rows: (string | null)[][] };
const mkData = (v: string): Data => ({ columns: ["Title", "X", "Y1"], rows: [["a", "1", v]] });

function m3Harness(opts: {
  onRun?: (h: M3Harness, call: number) => void;
  onPublish?: (h: M3Harness, call: number) => void;
  params?: Record<string, unknown>;
  infoConstant?: string;
}) {
  let data = mkData("1");
  let frozen = false;
  let params: Record<string, unknown> = opts.params ?? {};
  let constant = opts.infoConstant ?? "5";
  const h = {
    published: [] as number[],
    withdrawn: [] as number[],
    cached: [] as number[],
    calls: 0,
    setData: (d: Data) => {
      data = d;
    },
    freeze: () => {
      frozen = true;
    },
    setParams: (p: Record<string, unknown>) => {
      params = p;
    },
    setConstant: (v: string) => {
      constant = v;
    },
    deps: null as unknown as JobDeps,
  };
  const outcome = (d: Data) => ({
    testType: "nonlinear-regression",
    stats: [{ label: "fp", value: Number(d.rows[0]![2]) }],
    groups: [],
    notes: "",
  });
  h.deps = {
    getState: () =>
      ({
        nodes: {
          table_1: { id: "table_1", type: "table", name: "T", tableType: "xy", data },
          analysis_1: {
            id: "analysis_1",
            type: "analysis",
            name: "A",
            parentId: "table_1",
            analysisType: "remove-baseline",
            analysisParams: params,
            ...(frozen ? { frozen: true } : {}),
          },
          info_1: {
            id: "info_1",
            type: "info",
            name: "Info",
            parentId: null,
            info: { constants: [{ name: "Base", value: constant }], notes: "", linkedTableId: "table_1" },
          },
        },
        rootOrder: ["table_1", "info_1"],
        childOrder: {},
        activeNodeId: null,
        filePath: null,
        isDirty: false,
        revision: 0,
      }) as never,
    cacheAnalysisResult: (_id, r) => {
      h.cached.push((r as { stats: { value: number }[] }).stats[0]!.value);
    },
    publishResult: (_id, o) => {
      h.published.push((o as { stats: { value: number }[] }).stats[0]!.value);
      opts.onPublish?.(h, h.published.length);
    },
    withdrawResult: (_id, o) => {
      h.withdrawn.push((o as { stats: { value: number }[] }).stats[0]!.value);
    },
    run: (async (_t: unknown, d: Data) => {
      h.calls++;
      const o = outcome(d);
      opts.onRun?.(h, h.calls);
      return o;
    }) as never,
    isJobCancelled: () => false,
  };
  return h;
}
type M3Harness = ReturnType<typeof m3Harness>;
const job = {
  job_id: "j129",
  project_id: "p1",
  action: "run-analysis",
  args: { analysis_id: "analysis_1" },
  status: "running",
} as never;

await test("M3: edit during publish on the last attempt withdraws, error is honest", async () => {
  const h = m3Harness({
    onRun: (hh, n) => {
      if (n < 4) hh.setData(mkData(String(n + 1)));
    },
    onPublish: (hh) => hh.setData(mkData("99")),
  });
  await assert.rejects(() => executeRunAnalysis(job, h.deps), /no result from this run is published or cached/);
  assert.equal(h.calls, 4);
  assert.deepEqual(h.published, [4], "only attempt 4 reached publish");
  assert.deepEqual(h.withdrawn, [4], "and it was withdrawn");
  assert.deepEqual(h.cached, []);
});

await test("M3: freeze during publish withdraws and fails like freeze mid-run", async () => {
  const h = m3Harness({ onPublish: (hh) => hh.freeze() });
  await assert.rejects(() => executeRunAnalysis(job, h.deps), /frozen while it ran/);
  assert.deepEqual(h.published, [1]);
  assert.deepEqual(h.withdrawn, [1]);
  assert.deepEqual(h.cached, []);
});

await test("M3: params edited mid-run rerun on the new params", async () => {
  const seen: unknown[] = [];
  const h = m3Harness({
    params: { method: "a" },
    onRun: (hh, n) => {
      if (n === 1) hh.setParams({ method: "b" });
    },
  });
  const origRun = h.deps.run!;
  h.deps.run = (async (t: never, d: never, p: never) => {
    seen.push((p as { method?: string }).method);
    return origRun(t, d, p);
  }) as never;
  await executeRunAnalysis(job, h.deps);
  assert.equal(h.calls, 2, "stale params forced a rerun");
  assert.deepEqual(seen, ["a", "b"], "rerun used the edited params");
  assert.deepEqual(h.published, [1], "only the fresh outcome published");
});

await test("M3: info constant edited mid-run reruns with the new value", async () => {
  const seen: unknown[] = [];
  const h = m3Harness({
    params: { constantHook: "Base" },
    onRun: (hh, n) => {
      if (n === 1) hh.setConstant("7");
    },
  });
  const origRun = h.deps.run!;
  h.deps.run = (async (t: never, d: never, p: never) => {
    seen.push((p as { constant?: number }).constant);
    return origRun(t, d, p);
  }) as never;
  await executeRunAnalysis(job, h.deps);
  assert.equal(h.calls, 2, "stale constant forced a rerun");
  assert.deepEqual(seen, [5, 7]);
});

// ── L2: thumbnail pending loads ──────────────────────────────────────
await test("L2: get with newer refs during a pending load resolves to the new picture", async () => {
  const loads: string[] = [];
  let release: (url: string) => void = () => {};
  const cache = createThumbnailCache(
    () =>
      new Promise<string>((resolve) => {
        loads.push(`load${loads.length + 1}`);
        release = resolve;
      }),
    () => {},
  );
  const refsA = [{ v: 1 }];
  const refsB = [{ v: 2 }];
  const first = cache.get("g", refsA);
  const second = cache.get("g", refsB);
  assert.deepEqual(cache.keys(), ["g"], "pending key is visible to the prune");
  release("url-old");
  assert.equal(await first, "url-old");
  // The chained load starts after the first settles.
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(loads.length, 2, "a fresh load ran for the new refs");
  release("url-new");
  assert.equal(await second, "url-new");
  assert.equal(await cache.get("g", refsB), "url-new", "cached under the new refs");
});

await test("L2: evicting a pending key lands revoked and uncached", async () => {
  const revoked: string[] = [];
  let release: (url: string) => void = () => {};
  const cache = createThumbnailCache(
    () =>
      new Promise<string>((resolve) => {
        release = resolve;
      }),
    (url) => revoked.push(url),
  );
  const pending = cache.get("g", [{ v: 1 }]);
  assert.deepEqual(cache.keys(), ["g"]);
  cache.evict("g");
  release("url-dead");
  // Lib-flow facet: the landed URL is revoked, so the load rejects
  // rather than handing out a broken image (sidebar catch stands).
  await assert.rejects(pending, /evicted while loading/);
  assert.deepEqual(revoked, ["url-dead"]);
  assert.equal(cache.size, 0);
  assert.deepEqual(cache.keys(), []);
});

// ── L4: no-op store actions ──────────────────────────────────────────
await test("L4: reducer no-ops return the same state", () => {
  const s0 = makeInitialState();
  const tableId = s0.rootOrder[0];
  const data = s0.nodes[tableId].data!;
  assert.equal(reducer(s0, { type: "updateTable", id: tableId, data, label: "Sort" }), s0, "identity updateTable");

  const graph: ProjectNode = {
    id: "g1",
    type: "graph",
    name: "G",
    parentId: tableId,
    graphType: "xy-scatter",
    drawingObjects: [{ id: "o1", kind: "text", x: 0, y: 0, width: 10, height: 10, text: "hi" } as never],
  };
  const s1 = { ...s0, nodes: { ...s0.nodes, g1: graph } };
  assert.equal(reducer(s1, { type: "setDrawingSnap", nodeId: "g1", snap: true }), s1, "snap already on");
  assert.equal(
    reducer(s1, { type: "setDrawingGuides", nodeId: "g1", guides: undefined }),
    s1,
    "guides already absent",
  );
  assert.equal(
    reducer(s1, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { rotation: 0 } as never }),
    s1,
    "rotation 0 on unrotated",
  );
  assert.equal(
    reducer(s1, { type: "updateDrawingObject", nodeId: "g1", objectId: "o1", patch: { locked: false } as never }),
    s1,
    "locked:false on unlocked",
  );
  // A real change still applies.
  const s2 = reducer(s1, { type: "setDrawingSnap", nodeId: "g1", snap: false });
  assert.notEqual(s2, s1);
  assert.equal(s2.nodes.g1.drawingSnap, false);
  assert.equal(s2.past.length, s1.past.length + 1, "one undo step for the real change");

  // Zero-created batch: copies of the same nodes/lists.
  assert.equal(
    reducer(s0, {
      type: "batchAnalyses",
      nodes: { ...s0.nodes },
      childOrder: Object.fromEntries(Object.entries(s0.childOrder).map(([k, v]) => [k, [...v]])),
      activeNodeId: s0.activeNodeId,
    }),
    s0,
    "zero-created batch",
  );
});

await test("L4: sorting an already-sorted column returns the data itself", () => {
  const sorted: TableData = {
    columns: ["Title", "A"],
    rows: [
      ["r1", "1"],
      ["r2", "2"],
    ],
  };
  assert.equal(sortRowsByColumn(sorted, 1, "asc"), sorted);
  assert.notEqual(sortRowsByColumn(sorted, 1, "desc"), sorted);
});

await test("L5: per-column result maps key their fragment, not the inner table", () => {
  const src = readFileSync(new URL("../src/views/analyses/analysis-results-view.tsx", import.meta.url), "utf8");
  assert.equal(
    src.match(/<Fragment key=\{(?:t|c|col)\.column\}>/g)?.length,
    5,
    "transformed/converted/fraction/baseline/normalized fragments are keyed",
  );
  assert.ok(
    !/key=\{(?:t|c|col)\.column\}\s+title=/.test(src),
    "no key stranded on the inner Table (the keyless-fragment shape)",
  );
});

console.log(`sweep129-store-ui: ${passed} passed`);
