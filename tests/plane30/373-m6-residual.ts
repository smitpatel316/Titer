/// <reference types="node" />
// Plane 30 lane E (#373 M6 stale-consent residual, stacked on
// codex/extension-companion 454af584): single in-flight consent per
// panel, permitted/state/intent revalidated inside the dialog
// callback (at present time, after any queue wait), queued request +
// tab-switch/revoke -> no dialog presented, 5 concurrent -> 1 dialog.
// #380 (M1-M5,M10) and #383 (M7-M9,M11) carry no M6 pins; the session
// post-dialog rechecks they and #373 already had are pinned here as
// guards, and the present-time gate behaviour is the disproving part.
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { createCsvImportSession } from "../../src/plugins/host-import-csv";
import { snapshotHost } from "../../src/plugins/workspace";
import { sha256 } from "../../src/lib/release-source";
import type { ProjectNode } from "../../src/store/types";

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

// Fake FIFO dialog runner with the dialogGate's queue semantics:
// show callbacks run only when pumped, so a test can flip validity
// between enqueue and present time.
function fakeDialogs() {
  const queue: {
    label: string;
    show: () => Promise<unknown>;
    resolve: (v: unknown) => void;
    reject: (e: unknown) => void;
  }[] = [];
  const shown: string[] = [];
  const runDialog = <T>(label: string, show: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      queue.push({
        label,
        show: show as () => Promise<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
    });
  const pump = async () => {
    const next = queue.shift();
    if (!next) return false;
    shown.push(next.label);
    try {
      next.resolve(await next.show());
    } catch (err) {
      next.reject(err);
    }
    return true;
  };
  return { runDialog, pump, shown, queued: () => queue.length };
}

type GateFactory = (runDialog: <T>(label: string, show: () => Promise<T>) => Promise<T>) => {
  run<T>(key: string, label: string, stillValid: () => boolean, denied: T, show: () => Promise<T>): Promise<T>;
};
async function loadGate(): Promise<GateFactory> {
  const mod = (await import("../../src/plugins/consent-gate").catch(() => null)) as {
    createPanelConsentGate?: GateFactory;
  } | null;
  assert.ok(mod?.createPanelConsentGate, "consent-gate module with createPanelConsentGate present");
  return mod.createPanelConsentGate;
}

// ---------- guards: session seams already recheck after the dialog ----------

function captureState() {
  const table: ProjectNode = {
    id: "t", type: "table", name: "Results", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"]] },
  };
  return { revision: 1, activeNodeId: "t", nodes: { t: table } };
}

await section("guard: capture rejects when permission is revoked during the dialog (M6 guard)", async () => {
  const st = captureState();
  let allowed = true;
  const capture = snapshotHost(() => st, () => "tab", () => allowed, async () => {
    allowed = false;
    return true;
  });
  await assert.rejects(capture({ action: "capture" }), /permissions changed/);
});

const ORIGIN = "https://lab.example.invalid";
const IDENTITY = { id: "example.plugin", networkHosts: [ORIGIN] };
const CSV_TEXT = "Sample,A,B\r\nA1,1,2\r\n";

await section("guard: CSV confirm leaves destination unchanged on tab-switch during the dialog (M6 guard)", async () => {
  const stateA = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  const stateB = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  let active: never = stateA;
  let releaseConfirm: (v: boolean) => void = () => {};
  const created: unknown[] = [];
  const session = createCsvImportSession(IDENTITY, {
    get: () => active,
    title: () => "Untitled",
    confirm: () => new Promise<boolean>((resolve) => { releaseConfirm = resolve; }),
    create: (...args: unknown[]) => { created.push(args); return "fresh"; },
  });
  const { operationId } = await session.handle({ action: "target" }) as { operationId: string };
  const src = {
    origin: ORIGIN, labId: "lab", runId: "run", packageId: "pkg", version: 1,
    csvSha256: await sha256(new TextEncoder().encode(CSV_TEXT)),
  };
  const pending = session.handle({ action: "confirm", operationId, name: "Results", releaseSource: src });
  active = stateB;
  releaseConfirm(true);
  await assert.rejects(pending, /destination changed/);
  assert.equal(created.length, 0, "no table created in either project");
  assert.deepEqual(Object.keys((stateB as unknown as { nodes: object }).nodes), []);
});

await section("guard: concurrent second CSV confirm still rejects fresh-confirmation (M6 guard)", async () => {
  const stateA = { nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, revision: 0 } as never;
  let releaseConfirm: (v: boolean) => void = () => {};
  const session = createCsvImportSession(IDENTITY, {
    get: () => stateA,
    title: () => "Untitled",
    confirm: () => new Promise<boolean>((resolve) => { releaseConfirm = resolve; }),
    create: () => "fresh",
  });
  const { operationId } = await session.handle({ action: "target" }) as { operationId: string };
  const src = {
    origin: ORIGIN, labId: "lab", runId: "run", packageId: "pkg", version: 1,
    csvSha256: await sha256(new TextEncoder().encode(CSV_TEXT)),
  };
  const first = session.handle({ action: "confirm", operationId, name: "Results", releaseSource: src });
  await assert.rejects(
    session.handle({ action: "confirm", operationId, name: "Results", releaseSource: src }),
    /fresh confirmation/,
  );
  releaseConfirm(false);
  assert.deepEqual(await first, { confirmed: false });
});

// ---------- disproving: the per-panel consent gate (M6) ----------

await section("M6 five concurrent consents coalesce to one dialog (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let shows = 0;
  const show = async () => { shows++; return "Share"; };
  const resultsPromise = Promise.all(
    Array.from({ length: 5 }, () => g.run("capture:p", "pluginSnapshot", () => true, "Cancel", show)),
  );
  assert.equal(dialogs.queued(), 1, "one queued dialog for five concurrent requests");
  await dialogs.pump();
  assert.deepEqual(await resultsPromise, ["Share", "Share", "Share", "Share", "Share"]);
  assert.equal(shows, 1, "message presented once");
});

await section("M6 queued consent revalidates inside the callback: tab-switch -> no dialog (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let valid = true;
  let shows = 0;
  const pending = g.run("capture:p", "pluginSnapshot", () => valid, "Cancel", async () => {
    shows++;
    return "Share";
  });
  valid = false;
  await dialogs.pump();
  assert.equal(await pending, "Cancel");
  assert.equal(shows, 0, "dialog never presented after the tab switch");
});

await section("M6 queued consent revalidates inside the callback: revoke -> no dialog (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let permittedNow = true;
  let shows = 0;
  const show = async () => { shows++; return "Import"; };
  const first = g.run("import:p:1", "pluginImportCsv", () => permittedNow, "Cancel", show);
  const second = g.run("import:p:2", "pluginImportCsv", () => permittedNow, "Cancel", show);
  permittedNow = false;
  await dialogs.pump();
  await dialogs.pump();
  assert.equal(await first, "Cancel");
  assert.equal(await second, "Cancel");
  assert.equal(shows, 0, "neither queued dialog presented after revoke");
});

await section("M6 distinct intents present separately while still valid (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let shows = 0;
  const show = async () => { shows++; return "Share"; };
  const a = g.run("capture:p:a", "pluginSnapshot", () => true, "Cancel", show);
  const b = g.run("capture:p:b", "pluginSnapshot", () => true, "Cancel", show);
  await dialogs.pump();
  await dialogs.pump();
  assert.equal(await a, "Share");
  assert.equal(await b, "Share");
  assert.equal(shows, 2, "distinct consents each present once");
});

await section("M6 gate releases the key after settle (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let shows = 0;
  const show = async () => { shows++; return "Share"; };
  const first = g.run("capture:p", "pluginSnapshot", () => true, "Cancel", show);
  await dialogs.pump();
  assert.equal(await first, "Share");
  const second = g.run("capture:p", "pluginSnapshot", () => true, "Cancel", show);
  await dialogs.pump();
  assert.equal(await second, "Share");
  assert.equal(shows, 2, "a later request presents again");
});

// ---------- composition: snapshotHost through a gate-wrapped confirm ----------

await section("M6 five concurrent captures show one dialog and all resolve (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  const st = captureState();
  const allowed = true;
  let shows = 0;
  const capture = snapshotHost(() => st, () => "tab", () => allowed, (name: string, rows: number, columns: number) =>
    g.run(`capture:${name}:${rows}x${columns}`, "pluginSnapshot", () => allowed, false, async () => {
      shows++;
      return true;
    }));
  const all = Promise.allSettled(Array.from({ length: 5 }, () => capture({ action: "capture" })));
  // #380 computes the table fingerprint before consent, so the dialog
  // queues asynchronously; wait for it to land, then assert coalescing.
  for (let i = 0; i < 100 && dialogs.queued() === 0; i++) await new Promise((r) => setTimeout(r, 5));
  assert.equal(dialogs.queued(), 1, "one queued dialog for five concurrent captures");
  await dialogs.pump();
  const results = await all;
  assert.equal(shows, 1);
  assert.ok(results.every((r) => r.status === "fulfilled"), "every concurrent capture resolves");
});

await section("M6 queued capture after tab-switch/revoke never presents and captures nothing (M6)", async () => {
  const dialogs = fakeDialogs();
  const g = (await loadGate())(dialogs.runDialog);
  let st = captureState();
  let allowed = true;
  let shows = 0;
  const capture = snapshotHost(() => st, () => "tab", () => allowed, (name: string, rows: number, columns: number) =>
    g.run(`capture:${name}:${rows}x${columns}`, "pluginSnapshot", () => allowed && st.revision === 1, false, async () => {
      shows++;
      return true;
    }));
  const pending = capture({ action: "capture" });
  for (let i = 0; i < 100 && dialogs.queued() === 0; i++) await new Promise((r) => setTimeout(r, 5));
  allowed = false;
  st = { ...captureState(), revision: 2 };
  await dialogs.pump();
  await assert.rejects(pending, /cancelled|project changed/i);
  assert.equal(shows, 0, "consent dialog never presented");
  allowed = true;
  assert.deepEqual(await capture({ action: "check", snapshotId: "never-issued" }), { current: false });
});

// ---------- wiring pin: the view routes both consents through the gate ----------

await section("M6 panel view wires consents through the per-panel gate (M6)", async () => {
  const view = readFileSync("src/plugins/plugin-host-view.tsx", "utf8");
  assert.ok(view.includes("createPanelConsentGate"), "view builds the panel consent gate");
  assert.ok(view.includes("pluginSnapshot") && view.includes("pluginImportCsv"), "both consent labels routed");
  const gateSrc = readFileSync("src/plugins/consent-gate.ts", "utf8");
  assert.ok(gateSrc.includes("stillValid"), "revalidation hook present in gate");
});

console.log(`plane30/373-m6-residual: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
