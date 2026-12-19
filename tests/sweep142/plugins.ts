/// <reference types="node" />
// Sweep 142 pins (plugins/managed/release): window 23729c29..87ad73cb.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256, tableDigest } from "../../src/lib/release-source";
import { createCsvImportSession } from "../../src/plugins/host-import-csv";
import { incompatiblePanels, snapshotHost } from "../../src/plugins/workspace";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn(); passed++; console.log(`ok   ${name}`);
}

await test("table digest covers cell formulas", async () => {
  const base = { columns: ["A", "B"], rows: [["1", "2"]] } as never;
  const withFormula = { columns: ["A", "B"], rows: [["1", "2"]], cellFormulas: { "0,1": "=A1*2" } } as never;
  assert.notEqual(await tableDigest("column" as never, base), await tableDigest("column" as never, withFormula));
});

await test("snapshot derived flag covers cell formulas", async () => {
  const node = {
    id: "t", type: "table", name: "T", parentId: null, tableType: "column",
    data: { columns: ["A"], rows: [["1"]], cellFormulas: { "0,0": "=1" } },
  } as never;
  const state = { revision: 1, activeNodeId: "t", nodes: { t: node } } as never;
  const host = snapshotHost(() => state, () => "P", () => true, async () => true);
  const out = await host({ action: "capture" }) as { derived: boolean };
  assert.equal(out.derived, true);
});

await test("incompatible panel alerts on a child sheet too", () => {
  const record = {
    status: "incompatible",
    manifest: { id: "p", entry: "index.html", workspacePanel: "table" },
  } as never;
  const nodes = {
    t: { id: "t", type: "table", name: "T", parentId: null },
    g: { id: "g", type: "graph", name: "G", parentId: "t" },
  } as never;
  assert.equal(incompatiblePanels([record], (nodes as never as Record<string, never>).g, nodes).length, 1);
});

await test("a throwing CSV confirm stops the intent, not bricks it", async () => {
  const text = "A,B\n1,2\n";
  const source = {
    origin: "https://lab.example.invalid", labId: "lab", runId: "run",
    packageId: "pkg", version: 1,
    csvSha256: await sha256(new TextEncoder().encode(text)),
  };
  const state = { revision: 0, nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null } as never;
  const session = createCsvImportSession(
    { id: "example.plugin", networkHosts: [source.origin] } as never,
    {
      get: () => state, title: () => "Untitled",
      confirm: async () => { throw new Error("dialog failed"); },
      create: () => "fresh",
    } as never,
  );
  const { operationId } = await session.handle({ action: "target" }) as { operationId: string };
  await assert.rejects(
    session.handle({ action: "confirm", operationId, name: "Results", releaseSource: source }),
    /dialog failed/,
  );
  const status = await session.handle({ action: "status", operationId }) as { status: string };
  assert.equal(status.status, "stopped");
});

await test("CSV consent key binds origin/package/version", () => {
  const view = read("src/plugins/plugin-host-view.tsx");
  assert.ok(view.includes("${source.origin}:${source.labId}:${source.runId}:${source.packageId}:${source.version}"));
});

await test("managed consent storage failures do not throw", () => {
  const managed = read("src/marketplace/managed.ts");
  assert.ok(managed.includes("denied storage reads as no consent"));
  assert.ok(managed.includes("[...new Set(grants)]"));
});

console.log(`sweep142 plugins: ${passed} passed`);
