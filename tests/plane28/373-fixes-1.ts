/// <reference types="node" />
// Plane 28 lane E (#373 fixes part 1, stacked on codex/extension-companion):
// M1 post-commit receipt loss, M2 never-expiring done/stopped receipts,
// M3 operation-id stripping on duplicate/clone, M4 versioned canonical
// table digest, M5 consent-dialog identity + bidi/control rejection,
// M10 readColumns stateId token. Behavioural pins only, using exports
// that exist on the stacked base so the same file fails there.
import { strict as assert } from "node:assert";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createCsvImportSession } from "../../src/plugins/host-import-csv";
import { createImportDataHandler } from "../../src/plugins/host-import";
import { buildPluginHostRouterFor } from "../../src/plugins/plugin-host";
import { snapshotHost } from "../../src/plugins/workspace";
import { releaseForPlugin, sha256, tableDigest } from "../../src/lib/release-source";
import { cloneGraphPlan } from "../../src/lib/clone-graph";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import type { ProjectNode, TableData } from "../../src/store/types";

let passed = 0;
let failed = 0;
async function section(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`ok - ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL - ${name}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

const ORIGIN = "https://lab.example.invalid";
const IDENTITY = { id: "example.plugin", networkHosts: [ORIGIN] };
const CSV_TEXT = "Sample,A,B\r\nA1,1,2\r\n";
const OP_ID = "123e4567-e89b-42d3-a456-426614174000";

// ---------- M1/M2/M5 fake-host CSV session harness ----------
interface FakeOpts {
  approve?: boolean;
  throwAfterRecord?: boolean;
  visibleOnThrow?: boolean;
}
function csvHarness(opts: FakeOpts = {}) {
  const stateA = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  const stateB = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  let active: never = stateA;
  let pending: ProjectNode | undefined;
  let time = 0;
  const confirmArgs: unknown[][] = [];
  const session = createCsvImportSession(IDENTITY, {
    get: () => active,
    title: () => "Untitled",
    now: () => time,
    confirm: async (...args: unknown[]) => {
      confirmArgs.push(args);
      return opts.approve ?? true;
    },
    create: (_expected: unknown, tableType: unknown, data: unknown, name: string, source: unknown) => {
      const node = {
        id: "fresh", type: "table", name, parentId: null, tableType, data, releaseSource: source,
      } as unknown as ProjectNode;
      if (opts.throwAfterRecord) {
        if (opts.visibleOnThrow) {
          (active as { nodes: Record<string, ProjectNode> }).nodes.fresh = node;
          (active as { rootOrder: string[] }).rootOrder.push("fresh");
        } else {
          pending = node;
        }
        throw new Error("ack lost after dispatch");
      }
      pending = node;
      return "fresh";
    },
  });
  const settle = (cloneSource = false) => {
    if (!pending) return;
    if (cloneSource) pending = { ...pending, releaseSource: pending.releaseSource && { ...pending.releaseSource } };
    (active as { nodes: Record<string, ProjectNode> }).nodes[pending.id] = pending;
    (active as { rootOrder: string[] }).rootOrder.push(pending.id);
    pending = undefined;
  };
  return {
    session, confirmArgs, settle,
    setTime: (t: number) => { time = t; },
    switchTab: () => { active = stateB; },
    switchBack: () => { active = stateA; },
    state: () => active as unknown as { nodes: Record<string, ProjectNode>; rootOrder: string[] },
    source: async () => ({
      origin: ORIGIN, labId: "lab", runId: "run", packageId: "pkg", version: 1,
      csvSha256: await sha256(new TextEncoder().encode(CSV_TEXT)),
    }),
  };
}
async function confirmed(h: ReturnType<typeof csvHarness>, name = "Results") {
  const { operationId } = await h.session.handle({ action: "target" }) as { operationId: string };
  const src = await h.source();
  await h.session.handle({ action: "confirm", operationId, name, releaseSource: src });
  return operationId;
}
const commit = (h: ReturnType<typeof csvHarness>, operationId: string) =>
  h.session.handle({ action: "commit", operationId, dataBase64: btoa(CSV_TEXT) });
const statusOf = (h: ReturnType<typeof csvHarness>, operationId: string) =>
  h.session.handle({ action: "status", operationId });

await section("M1 deferred settle + tab switch -> one node + receipt (M1)", async () => {
  const h = csvHarness();
  const op = await confirmed(h);
  const first = await commit(h, op) as { status: string };
  assert.equal(first.status, "unresolved", "not settled yet");
  h.switchTab();
  assert.deepEqual(await statusOf(h, op), { status: "unresolved" }, "other tab must not disclose or adopt");
  h.switchBack();
  h.settle(true); // settle clones the release source, like a reload does
  const after = await statusOf(h, op) as { status: string; table_id?: string };
  assert.equal(after.status, "imported");
  assert.equal(after.table_id, "fresh");
  assert.equal(h.state().rootOrder.length, 1, "exactly one table");
  await assert.rejects(commit(h, op), /fresh confirmation/, "commit retry never recreates");
  assert.equal(h.state().rootOrder.length, 1);
});

await section("M1 lost ack after dispatch adopts the one matching table (M1)", async () => {
  const h = csvHarness({ throwAfterRecord: true, visibleOnThrow: true });
  const op = await confirmed(h);
  const result = await commit(h, op) as { status: string; table_id?: string };
  assert.equal(result.status, "imported", "commit returns the adopted receipt instead of throwing");
  assert.equal(result.table_id, "fresh");
  assert.equal(h.state().rootOrder.length, 1);
});

await section("M1 deferred adoption via status after a lost ack (M1)", async () => {
  const h = csvHarness({ throwAfterRecord: true, visibleOnThrow: false });
  const op = await confirmed(h);
  await assert.rejects(commit(h, op), /ack lost/);
  h.settle(true);
  const after = await statusOf(h, op) as { status: string };
  assert.equal(after.status, "imported", "status adopts once the store settles");
  assert.equal(h.state().rootOrder.length, 1);
});

await section("M1 legacy importData carries a caller operation id (M1)", async () => {
  const calls: unknown[][] = [];
  const handler = createImportDataHandler(async (...args: unknown[]) => {
    calls.push(args);
    return { table_id: "t1" };
  }, IDENTITY);
  const src = { ...(await csvHarness().source()), pluginId: "spoof" };
  await handler("titer.importData", { path: "/tmp/x.csv", name: "R", releaseSource: src, operationId: OP_ID });
  assert.equal(calls[0][3], OP_ID, "operation id reaches dispatch");
});

await section("M1 legacy importData refuses operationId without releaseSource (M1)", async () => {
  const handler = createImportDataHandler(async () => ({ table_id: "t1" }), IDENTITY);
  await assert.rejects(
    handler("titer.importData", { path: "/tmp/x.csv", operationId: OP_ID }),
    /operationId needs a releaseSource/,
  );
  await assert.rejects(
    handler("titer.importData", { path: "/tmp/x.csv", operationId: "not-a-uuid", releaseSource: await csvHarness().source() }),
    /operationId must be a UUID/,
  );
});

await section("M2 done receipt never expires (M2)", async () => {
  const h = csvHarness();
  const op = await confirmed(h);
  await commit(h, op);
  h.settle();
  h.setTime(10 * 60_000);
  const after = await statusOf(h, op) as { status: string };
  assert.equal(after.status, "imported");
});

await section("M2 stopped receipt never expires (M2)", async () => {
  const h = csvHarness({ approve: false });
  const { operationId } = await h.session.handle({ action: "target" }) as { operationId: string };
  const answer = await h.session.handle({
    action: "confirm", operationId, name: "Results", releaseSource: await h.source(),
  }) as { confirmed: boolean };
  assert.equal(answer.confirmed, false);
  h.setTime(10 * 60_000);
  assert.deepEqual(await statusOf(h, operationId), { status: "stopped" });
});

await section("M2 write steps still expire after the TTL (M2 guard)", async () => {
  const h = csvHarness();
  const { operationId } = await h.session.handle({ action: "target" }) as { operationId: string };
  h.setTime(120_000);
  await assert.rejects(
    h.session.handle({ action: "confirm", operationId, name: "Results", releaseSource: await h.source() }),
    /destination changed or expired/,
  );
});

// ---------- M3 duplicate/clone stripping ----------
const RELEASED: ProjectNode["releaseSource"] = {
  pluginId: "example.plugin", origin: ORIGIN, labId: "lab", runId: "run",
  packageId: "pkg", version: 1, csvSha256: "a".repeat(64), tableSha256: "b".repeat(64),
  importOperationId: OP_ID,
};
function stateWithReleasedTable() {
  const table: ProjectNode = {
    id: "t", type: "table", name: "Results", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] }, releaseSource: RELEASED,
  };
  const graph: ProjectNode = { id: "g", type: "graph", name: "Graph", parentId: "t", tableType: "column" };
  return {
    base: { ...makeInitialState(), nodes: { t: table, g: graph }, rootOrder: ["t"], childOrder: { t: ["g"] }, activeNodeId: "t" },
    table, graph,
  };
}
function assertStripped(node: ProjectNode | undefined, label: string) {
  assert.ok(node, `${label} exists`);
  assert.equal(node.releaseSource?.packageId, "pkg", `${label} keeps provenance`);
  assert.equal(node.releaseSource?.importOperationId, undefined, `${label} strips operation id`);
}

await section("M3 duplicateNode strips operation id (M3)", async () => {
  const { base } = stateWithReleasedTable();
  const next = reducer(base, { type: "duplicateNode", id: "t" });
  const copy = Object.values(next.nodes).find((n) => n.id !== "t" && n.id !== "g");
  assertStripped(copy, "duplicateNode copy");
});

await section("M3 duplicateFamily strips operation id (M3)", async () => {
  const { base } = stateWithReleasedTable();
  const next = reducer(base, { type: "duplicateFamily", id: "t" });
  const copy = Object.values(next.nodes).find((n) => n.type === "table" && n.id !== "t");
  assertStripped(copy, "duplicateFamily copy");
});

await section("M3 duplicate (table+children) strips operation id (M3)", async () => {
  const { base } = stateWithReleasedTable();
  const next = reducer(base, { type: "duplicate", id: "t", copies: { t: "t2", g: "g2" } });
  assertStripped(next.nodes.t2, "duplicate copy");
});

await section("M3 clone-graph plan strips operation id (M3 same-root-cause)", async () => {
  const { base } = stateWithReleasedTable();
  const plan = cloneGraphPlan(
    { nodes: base.nodes, rootOrder: base.rootOrder, childOrder: base.childOrder },
    "g", { clearY: true, clearX: false, clearTitles: false },
  );
  assert.ok("plan" in plan, JSON.stringify(plan));
  const tables = Object.values(plan.plan.nodes).filter((n) => n.type === "table");
  assert.equal(tables.length, 1);
  assertStripped(tables[0], "clone-graph table");
});

// ---------- M4 digest ----------
const digestData = (patch: Record<string, unknown> = {}): TableData => ({
  columns: ["Title", "A", "B"],
  rows: [["r1", "1", "2"]],
  variableTypes: { A: { type: "continuous", manual: false }, B: { type: "continuous", manual: false } },
  rowGroups: [{ name: "WT", count: 1 }],
  ...patch,
} as TableData);

await section("M4 every semantic field flips the digest (M4)", async () => {
  const baseDigest = await tableDigest("multiple", digestData());
  const mutations: [string, Record<string, unknown>][] = [
    ["calculated", { calculated: [{ name: "C", formula: "A+B" }] }],
    ["variableTypes", { variableTypes: { A: { type: "categorical", manual: false }, B: { type: "continuous", manual: false } } }],
    ["labelVariable", { labelVariable: "A" }],
    ["levelOrder", { levelOrder: { B: ["x"] } }],
    ["errorFormat", { errorFormat: "sd" }],
    ["xConversion", { xConversion: { kind: "date", format: "YMD" } }],
    ["summaryFormat", { summaryFormat: "preCalculated" }],
    ["integerColumns", { integerColumns: { A: true } }],
    ["rows (v1 guard)", { rows: [["r1", "9", "2"]] }],
    ["excluded (v1 guard)", { excluded: ["0,1"] }],
  ];
  for (const [label, patch] of mutations) {
    assert.notEqual(await tableDigest("multiple", digestData(patch)), baseDigest, label);
  }
});

await section("M4 canonical serialization ignores key order (M4)", async () => {
  const a = await tableDigest("multiple", digestData());
  const reordered = digestData({
    variableTypes: { B: { manual: false, type: "continuous" }, A: { manual: false, type: "continuous" } },
    rowGroups: [{ count: 1, name: "WT" }],
  });
  assert.equal(await tableDigest("multiple", reordered), a);
});

await section("M4 presentation changes do not flip the digest (M4 guard)", async () => {
  const a = await tableDigest("multiple", digestData());
  assert.equal(await tableDigest("multiple", digestData({ widths: { A: 999 } })), a, "widths");
  assert.equal(await tableDigest("multiple", digestData({ decimals: { A: 3 } })), a, "decimals");
  assert.equal(await tableDigest("multiple", digestData({ notes: "hi" })), a, "notes");
});

await section("M4 legacy v1 stored digest still reads unmodified (M4 guard)", async () => {
  const data = digestData();
  const v1contents = ["multiple", data.columns, data.rows, [...(data.excluded ?? [])].sort(),
    data.groups, data.subgroups, data.replicates, data.summary, data.rowGroups, data.xFormat, data.rowTitleHeader];
  const v1 = createHash("sha256").update(JSON.stringify(v1contents)).digest("hex");
  const node: ProjectNode = {
    id: "t", type: "table", name: "Results", parentId: null, tableType: "multiple", data,
    releaseSource: { pluginId: "example.plugin", origin: ORIGIN, labId: "lab", runId: "run", packageId: "pkg", version: 1, csvSha256: "a".repeat(64), tableSha256: v1 },
  };
  assert.equal((await releaseForPlugin(node, IDENTITY)).releaseSource?.modified, false);
  const edited: ProjectNode = { ...node, data: digestData({ rows: [["r1", "9", "2"]] }) };
  assert.equal((await releaseForPlugin(edited, IDENTITY)).releaseSource?.modified, true);
});

// ---------- M5 consent surfaces ----------
function captureState(name: string) {
  const table: ProjectNode = {
    id: "t", type: "table", name, parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
  };
  return { revision: 1, activeNodeId: "t", nodes: { t: table } };
}

await section("M5 capture rejects a bidi table name before consent (M5)", async () => {
  let confirmed = false;
  const st = captureState("Bad\u202EName");
  const capture = snapshotHost(() => st, () => "tab", () => true, async () => {
    confirmed = true;
    return true;
  });
  await assert.rejects(capture({ action: "capture" }), /cannot be shown safely/);
  assert.equal(confirmed, false);
});

await section("M5 capture consent receives the short fingerprint (M5)", async () => {
  const seen: unknown[] = [];
  const st = captureState("Good");
  const capture = snapshotHost(() => st, () => "tab", () => true, async (...args: unknown[]) => {
    seen.push(...args);
    return true;
  });
  const snap = await capture({ action: "capture" }) as { tableSha256: string };
  assert.equal(seen[3], snap.tableSha256.slice(0, 12));
});

await section("M5 importCsv confirm rejects control characters in the name (M5)", async () => {
  const h = csvHarness();
  const { operationId } = await h.session.handle({ action: "target" }) as { operationId: string };
  await assert.rejects(
    h.session.handle({ action: "confirm", operationId, name: "Bad\u0085Name", releaseSource: await h.source() }),
    /table name, declared server/,
  );
  assert.equal(h.confirmArgs.length, 0, "consent surface never shown");
});

await section("M5 saveFile rejects a bidi filename before any dialog (M5)", async () => {
  let saved = false;
  const router = buildPluginHostRouterFor(IDENTITY, {
    dispatch: async () => ({}),
    readTable: async () => ({}),
    readColumns: async () => ({}),
    saveFile: async () => { saved = true; return { path: "/tmp/x" }; },
    openLink: async () => ({}),
  });
  await assert.rejects(router("titer.saveFile", { filename: "bad\u202E.csv", dataBase64: "eA==" }), /bidirectional/);
  assert.equal(saved, false);
});

// ---------- M10 stateId token ----------
await section("M10 readColumns exposes stateId, not projectId (M10)", async () => {
  const view = readFileSync("src/plugins/plugin-host-view.tsx", "utf8");
  assert.ok(view.includes("stateId: csv?.projectId"), "stateId field present");
  assert.ok(!view.includes("projectId: csv"), "misleading projectId name gone");
  const docs = readFileSync("docs/workspace-extensions.md", "utf8");
  assert.ok(docs.includes("`stateId`"), "identity documented");
  assert.ok(docs.includes("never expire"), "receipt TTL documented");
});

console.log(`plane28/373-fixes-1: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
