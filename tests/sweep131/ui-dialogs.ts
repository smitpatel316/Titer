/// <reference types="node" />
// Sweep 131 lane C pins (components/store/dialog-gate TS):
//  1. seq 750 symmetric gate — a render span waits while a dialog is
//     showing or queued ahead of it (FIFO), with a reentrancy
//     exemption for spans nested in the dialog's own callback.
//  2. Batch Analyze tab-switch misdirect + reset wiping input.
//  3. approvedAbsolute forgeable in a project file — stripped on load.
//  4. Telemetry consent cross-window sync via the storage event.
//  5. Tab bar nested-interactive close button; keyboardClose on cancel.
//  6. Autosave-off wording backwards.
//  7. Drawing copy/paste dedup eating rapid copy-then-paste.
//  8. Dialog-gate backend begin fail-open / end wedge.
// Run: node --import tsx tests/sweep131/ui-dialogs.ts
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`ok   ${name}`);
}
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
};
const deferred = <T>() => {
  let resolveFn!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolveFn = res;
  });
  return { promise, resolve: resolveFn };
};

// ── 4. Telemetry consent storage sync (fake window first: the module
// installs its storage listener on the global window at load) ───────
{
  const fakeWindow = new EventTarget();
  const store = new Map<string, string>();
  Object.assign(globalThis, {
    window: fakeWindow,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    },
  });
  const consent = await import("../../src/lib/telemetry-consent");
  await test("4: storage event for a consent key re-dispatches consent-changed", () => {
    let heard = 0;
    fakeWindow.addEventListener(consent.TELEMETRY_CONSENT_CHANGED_EVENT, () => heard++);
    const fire = (key: string | null) => {
      const event = new Event("storage");
      Object.assign(event, { key });
      fakeWindow.dispatchEvent(event);
    };
    fire(consent.TELEMETRY_USAGE_KEY);
    fire(consent.TELEMETRY_RELIABILITY_KEY);
    fire(consent.TELEMETRY_ASKED_KEY);
    fire(null); // whole-storage clear settles consent too
    fire("titer.something-else");
    assert.equal(heard, 4);
    assert.equal(consent.isTelemetryConsentStorageKey("titer.autosave"), false);
  });
  // Other modules must not see the fake window.
  delete (globalThis as { window?: unknown }).window;
}

const { DialogGate, SharedProcessGate } = await import("../../src/lib/dialog-gate");

// ── 1. Symmetric gate ───────────────────────────────────────────────
await test("1: render span waits while a dialog is showing", async () => {
  const gate = new DialogGate(() => {});
  const sheet = deferred<string>();
  const dialog = gate.runDialog("alert", () => sheet.promise);
  await tick();
  let rendered = false;
  const rendering = gate.withRender("figure-svg", async () => {
    rendered = true;
  });
  await tick();
  assert.equal(rendered, false, "render must not start under an open sheet");
  assert.deepEqual(gate.snapshot().rendersQueued, ["figure-svg"]);
  sheet.resolve("Ok");
  await dialog;
  await rendering;
  assert.equal(rendered, true);
  assert.equal(gate.snapshot().busy, 0);
});

await test("1: FIFO — queued dialog ahead of render, render ahead of later dialog", async () => {
  const gate = new DialogGate(() => {});
  const span = deferred<void>();
  const order: string[] = [];
  const first = gate.withRender("export", () => span.promise);
  const dialog = gate.runDialog("alert", async () => {
    order.push("dialog");
    return "Ok";
  });
  const render = gate.withRender("figure-svg", async () => {
    order.push("render");
  });
  const lateDialog = gate.runDialog("confirm", async () => {
    order.push("late-dialog");
    return "Ok";
  });
  await tick();
  span.resolve();
  await Promise.all([first, dialog, render, lateDialog]);
  assert.deepEqual(order, ["dialog", "render", "late-dialog"]);
});

await test("1: span nested in the dialog callback is exempt (ctx and sync)", async () => {
  const gate = new DialogGate(() => {});
  const order: string[] = [];
  const answer = await gate.runDialog("alert", async (ctx) => {
    // Synchronously nested: recognized without the ctx.
    await gate.withRender("sync-nested", async () => {
      order.push("sync-nested");
    });
    // Started later, through the ctx door.
    await ctx.withRender("ctx-nested", async () => {
      order.push("ctx-nested");
    });
    return "Ok";
  });
  assert.equal(answer, "Ok");
  assert.deepEqual(order, ["sync-nested", "ctx-nested"]);
  assert.equal(gate.snapshot().busy, 0);
});

await test("1: cross-window render waits for the other window's dialog", async () => {
  const shared = new SharedProcessGate(() => {});
  const gateA = new DialogGate(() => {}, shared, "project-1");
  const gateB = new DialogGate(() => {}, shared, "project-2");
  const sheet = deferred<string>();
  const dialog = gateA.runDialog("alert", () => sheet.promise);
  await tick();
  let rendered = false;
  const rendering = gateB.withRender("figure-svg", async () => {
    rendered = true;
  });
  await tick();
  assert.equal(rendered, false, "window B must not churn under window A's sheet");
  assert.deepEqual(shared.snapshot().rendersQueued, [{ window: "project-2", label: "figure-svg" }]);
  sheet.resolve("Ok");
  await dialog;
  await rendering;
  assert.equal(rendered, true);
});

await test("1: beginRender waits too, and takes its place synchronously", async () => {
  const shared = new SharedProcessGate(() => {});
  const gateA = new DialogGate(() => {}, shared, "project-1");
  const gateB = new DialogGate(() => {}, shared, "project-2");
  // Same tick: A's span registers before B's dialog is requested, so
  // B's dialog queues behind it instead of slipping into the gap.
  const beginning = gateA.beginRender("figure-svg");
  let shown = false;
  const dialog = gateB.runDialog("alert", async () => {
    shown = true;
    return "Ok";
  });
  await tick();
  assert.equal(shown, false);
  await beginning;
  await gateA.endRender("figure-svg");
  await dialog;
  assert.equal(shown, true);
});

// ── 8. Backend failure handling ─────────────────────────────────────
await test("8: backend begin failure fails closed — fn never runs", async () => {
  let beginCalls = 0;
  const backend = {
    beginRender: async () => {
      beginCalls++;
      throw new Error("ipc down");
    },
    endRender: async () => {},
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const gate = new DialogGate(() => {}, backend, "project-1", { retryDelaysMs: [0, 0] });
  let ran = false;
  await assert.rejects(
    gate.withRender("figure-svg", async () => {
      ran = true;
    }),
    /ipc down/,
  );
  assert.equal(ran, false, "render must not run unregistered");
  assert.equal(beginCalls, 3, "begin retries before failing closed");
  assert.equal(gate.snapshot().busy, 0, "local span withdrawn");
});

await test("8: backend end failure reconciles on the watchdog", async () => {
  let endCalls = 0;
  const backend = {
    beginRender: async () => {},
    endRender: async () => {
      endCalls++;
      if (endCalls <= 3) throw new Error("ipc down");
    },
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const logs: string[] = [];
  const gate = new DialogGate((line) => logs.push(line), backend, "project-1", {
    retryDelaysMs: [0],
    watchdogMs: 1,
    watchdogMaxAttempts: 5,
  });
  await gate.withRender("figure-svg", async () => {});
  // Retries (2 calls) failed; the watchdog keeps reconciling.
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(endCalls >= 4, `watchdog retried the end (calls=${endCalls})`);
  assert.ok(logs.some((l) => l.includes("reconciled by watchdog")));
});

await test("8: backend release failure reconciles instead of wedging the slot", async () => {
  let releaseCalls = 0;
  const backend = {
    beginRender: async () => {},
    endRender: async () => {},
    acquireDialog: async () => {},
    releaseDialog: async () => {
      releaseCalls++;
      if (releaseCalls <= 2) throw new Error("ipc down");
    },
  };
  const gate = new DialogGate(() => {}, backend, "project-1", {
    retryDelaysMs: [0],
    watchdogMs: 1,
    watchdogMaxAttempts: 5,
  });
  const answer = await gate.runDialog("alert", async () => "Ok");
  assert.equal(answer, "Ok");
  await new Promise((r) => setTimeout(r, 30));
  assert.ok(releaseCalls >= 3, `watchdog retried the release (calls=${releaseCalls})`);
  assert.equal(gate.snapshot().showing, null);
});

// ── 3. approvedAbsolute stripped on project load ────────────────────
await test("3: a forged approvedAbsolute does not survive project load", async () => {
  const { parseProjectFile } = await import("../../src/lib/project-file");
  const parsed = parseProjectFile({
    app: "titer",
    project: {
      nodes: {
        t1: { id: "t1", type: "table", name: "Data", parentId: null, tableType: "column", data: { columns: ["Title", "A"], rows: [["r1", "1"]] } },
        fig1: {
          id: "fig1",
          type: "figure",
          name: "Figure",
          parentId: null,
          panels: [
            {
              graphId: "",
              kind: "image",
              label: "A",
              title: "",
              row: 0,
              col: 0,
              rowSpan: 1,
              colSpan: 1,
              image: { path: "/Users/someone/secret.png", approvedAbsolute: true, width: 10 },
            },
            {
              graphId: "",
              kind: "image",
              label: "B",
              title: "",
              row: 0,
              col: 1,
              rowSpan: 1,
              colSpan: 1,
              image: { path: "beside.png", relative: true },
            },
          ],
          grid: { rows: 1, cols: 2 },
        },
      },
      rootOrder: ["t1", "fig1"],
      childOrder: {},
      activeNodeId: "fig1",
    },
  });
  assert.ok(!("error" in parsed), "project parses");
  if ("error" in parsed) return;
  const panels = parsed.project.nodes.fig1.panels ?? [];
  assert.equal(panels[0].image?.path, "/Users/someone/secret.png", "the ref itself is kept");
  assert.equal(panels[0].image?.approvedAbsolute, undefined, "consent is stripped");
  assert.equal(panels[1].image?.relative, true, "honest refs untouched");
});

// ── Source pins: 2, 5, 6, 7 + native wiring ────────────────────────
await test("2: batch dialog captures origin tab and resets only on fresh open", () => {
  const src = read("src/components/batch-analyze-dialog.tsx");
  assert.ok(src.includes("const originTabId = store.activeTabId"), "origin tab captured at Apply");
  assert.ok(src.includes("getTabState(originTabId)?.nodes"), "collector resolves in the origin tab");
  assert.ok(src.includes("createTableWithDataInTab(originTabId"), "results land in the origin tab");
  assert.ok(!src.includes("nodesRef.current[created"), "collector never reads the active tab");
  assert.ok(src.includes("sessionsRef"), "reset is session-scoped (per-tab sessions since sweep 132)");
  assert.ok(!src.includes("[open, targetTableId, tables]"), "outline changes no longer reset input");
  const store = read("src/store/use-project-store.tsx");
  assert.ok(store.includes("createTableWithDataInTab"), "store routes via applyToTab");
  assert.ok(store.includes('type: "applyToTab", tabId, action: { type: "createTable"'), "applyToTab create");
});

await test("5: tab and close are sibling buttons; keyboardClose clears on cancel", () => {
  const src = read("src/components/tab-bar.tsx");
  const tabButton = src.indexOf('role="tab"');
  const closeButton = src.indexOf("Close ${tab.title}");
  assert.ok(tabButton > 0 && closeButton > tabButton, "tab button precedes close button");
  const between = src.slice(tabButton, closeButton);
  assert.ok(between.includes("</button>"), "tab button closes before the close button (siblings)");
  assert.ok(src.includes("requestKeyboardClose"), "keyboard close goes through the settle path");
  assert.ok(src.includes("keyboardClose.current = null"), "cancel clears the pending record");
  assert.ok(
    read("src/components/app-shell.tsx").includes("onRequestCloseTab={(tabId) => documentActions.closeTab(tabId)}"),
    "shell returns the close promise so cancel is observable",
  );
});

await test("6: autosave-off wording says Titer asks, not saves silently", () => {
  for (const file of ["src/components/inspector.tsx", "src/components/preferences-dialog.tsx"]) {
    const src = read(file);
    assert.ok(!src.includes("saves dirty local projects without asking"), `${file}: backwards text gone`);
    assert.ok(src.includes("will still ask about unsaved changes"), `${file}: honest off text`);
  }
});

await test("7: drawing transfer dedup is per-direction, stamped on transfer", () => {
  const src = read("src/components/drawing-objects.tsx");
  assert.ok(!src.includes("transferAtRef"), "shared stamp gone");
  assert.ok(src.includes("copyAtRef") && src.includes("pasteAtRef"), "per-direction stamps");
  const paste = src.slice(src.indexOf("const pasteFromClipboard"), src.indexOf("const pasteRef"));
  assert.ok(
    paste.indexOf("parseDrawingTransfer") >= 0 &&
      paste.indexOf("pasteAtRef.current = Date.now()") >= 0 &&
      paste.indexOf("parseDrawingTransfer") < paste.indexOf("pasteAtRef.current = Date.now()"),
    "paste stamps only after a real payload parses",
  );
  const copy = src.slice(src.indexOf("const copySelectionToClipboard"), src.indexOf("const copyRef"));
  assert.ok(
    copy.indexOf("if (!ids.length) return;") >= 0 &&
      copy.indexOf("stamp.current = now") >= 0 &&
      copy.indexOf("if (!ids.length) return;") < copy.indexOf("stamp.current = now"),
    "copy stamps only with a real selection",
  );
});

await test("1/8: native backend passes exempt to the Rust gate (lane D)", () => {
  const src = read("src/native.ts");
  assert.ok(src.includes('invoke<void>("dialog_gate_begin", { label, exempt:'), "begin carries exempt");
  assert.ok(src.includes('invoke<void>("dialog_gate_end", { label, exempt:'), "end carries exempt");
});

console.log(`\n${passed} passed`);
