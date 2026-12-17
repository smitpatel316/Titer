/// <reference types="node" />
/* global console, process, setTimeout, setInterval, clearInterval */
/* eslint-disable @typescript-eslint/no-explicit-any */
// Lane C (Round 22): coverage ratchets + hotspot behaviour tests on the
// 2.7.1 base (origin/main e5b6824b). Standalone:
//   node --import tsx tests/plane22/c.ts
// Held: `evaluateGatesInRust` arg-mapping has no row here — mocking
// `@tauri-apps/api/core` needs a node:test context (`mock.module`
// throws `#mocks` outside `test()`), which this plain-script harness
// has none of; the mapping was probe-verified in a throwaway --test
// script (command/args/predicate-null/result all pinned there) and
// is not shipped as a row. See the PR body.
// Every row drives a PUBLIC API (or an injected seam) for branches the
// existing suites do not reach. Rows are PASS-on-base coverage pins
// unless labelled FIX (FAIL on base, PASS on head after the fix).
// Deliberately NOT duplicated here (read before writing): dialog-gate
// FIFO/exempt/fail-closed/watchdog-reconcile (sweep131/ui-dialogs,
// sweep132/dialogs, sweep133/ui, plane12-15/crash750), gating
// predicates + tree edits (plane18/g, plane19/g, checks.ts),
// gating-tree depth/cycle (sweep134/flow), compensation ragged/dup/
// surplus columns (plane16b/c, sweep133/flow, sweep134/flow),
// estimator overflow (plane13/c Low38), updater/plugin/channel
// hotspots (plane21/d on PR #321). Keyed by PR, never by Plane seq.
// Synthetic data only.
import { deepStrictEqual, strictEqual } from "node:assert/strict";
import { DialogGate, SharedProcessGate, type ProcessGateBackend } from "../../src/lib/dialog-gate";
import {
  compensateColumns,
  compensateFluorochromeColumns,
  estimateSpilloverFromControls,
  invertMatrix,
  parseSpilloverCsv,
  parseSpilloverKeyword,
  unappliedCompensationState,
  validateSpillover,
} from "../../src/flow/compensation";
import {
  createPopulation,
  deletePopulation,
  renamePopulation,
  reparentPopulation,
  validateGatingTree,
} from "../../src/flow/gating";
import type { FlowPopulationPredicate, FlowPopulationRef } from "../../src/flow/sample";
import { getUpdateStatus, setUpdateStatus, subscribeUpdateStatus } from "../../src/lib/update-status";
import {
  UPDATE_OFFER_DELAY_MS,
  availableUpdateFor,
  isUpdateOfferable,
} from "../../src/marketplace/updates";
import type { MarketplaceListing } from "../../src/marketplace/index";

let passed = 0;
let failed = 0;
let skipped = 0;
const failures: string[] = [];
function check(name: string, cond: boolean, detail?: string): void {
  if (cond) {
    passed++;
    console.log(`ok ${passed + failed} - ${name}`);
  } else {
    failed++;
    failures.push(detail ? `${name} (${detail})` : name);
    console.log(`FAIL ${passed + failed} - ${name}${detail ? ` :: ${detail}` : ""}`);
  }
}
function throwsCheck(name: string, fn: () => unknown, re: RegExp): void {
  try {
    fn();
    check(name, false, "did not throw");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    check(name, re.test(msg), `threw: ${msg}`);
  }
}
const noopLog = (): void => {};
const eq = (a: unknown, b: unknown): boolean => {
  try {
    deepStrictEqual(a, b);
    return true;
  } catch {
    return false;
  }
};

// ── A: dialog-gate edges the sweep131-133/crash750 pins miss ───────────
{
  const logs: string[] = [];
  const gate = new SharedProcessGate((l) => logs.push(l));
  await gate.endRender("w1", "never-begun");
  check(
    "A1 SharedProcessGate.endRender without begin is ignored, busy stays 0",
    gate.snapshot().busy === 0 && logs.some((l) => l.includes("without a matching begin")),
    logs.join(" | "),
  );
}
{
  const gate = new SharedProcessGate(noopLog);
  const slot = await gate.acquireDialog("w1", "alert");
  await gate.releaseDialog("w1", "alert", slot + 1000);
  const afterWrongId = gate.snapshot().showing;
  await gate.releaseDialog("w2", "alert");
  const afterWrongWindow = gate.snapshot().showing;
  check(
    "A2 SharedProcessGate stale slot-id and wrong-window releases are ignored",
    afterWrongId?.label === "alert" && afterWrongWindow?.window === "w1",
    JSON.stringify({ afterWrongId, afterWrongWindow }),
  );
  await gate.releaseDialog("w9", "whatever", slot);
  check(
    "A3 SharedProcessGate slot id alone frees the slot (window/label unchecked)",
    gate.snapshot().showing === null,
  );
  const slot2 = await gate.acquireDialog("w1", "ask");
  await gate.releaseDialog("w1", "ask");
  check(
    "A4 SharedProcessGate legacy window+label release frees its grant",
    typeof slot2 === "number" && gate.snapshot().showing === null,
  );
}
{
  const gate = new SharedProcessGate(noopLog);
  await gate.beginRender("w1", "render1");
  let dialogGranted = false;
  let renderGranted = false;
  const pDialog = gate.acquireDialog("w2", "ask").then(() => {
    dialogGranted = true;
  });
  const pRender = gate.beginRender("w2", "render2").then(() => {
    renderGranted = true;
  });
  const snap = gate.snapshot();
  check(
    "A5 SharedProcessGate snapshot projects busy/queued/rendersQueued",
    snap.busy === 1 &&
      snap.showing === null &&
      snap.queued.length === 1 &&
      snap.queued[0]?.window === "w2" &&
      snap.queued[0]?.label === "ask" &&
      snap.rendersQueued.length === 1 &&
      snap.rendersQueued[0]?.label === "render2" &&
      !dialogGranted &&
      !renderGranted,
    JSON.stringify(snap),
  );
  await gate.endRender("w1", "render1");
  await pDialog;
  check(
    "A6 SharedProcessGate earlier-queued dialog grants before later render",
    dialogGranted && !renderGranted && gate.snapshot().showing?.label === "ask",
  );
  await gate.releaseDialog("w2", "ask");
  await pRender;
  check(
    "A7 SharedProcessGate queued render grants after the dialog releases",
    renderGranted && gate.snapshot().busy === 1 && gate.snapshot().rendersQueued.length === 0,
  );
  await gate.endRender("w2", "render2");
}
{
  const logs: string[] = [];
  const gate = new SharedProcessGate((l) => logs.push(l));
  gate.forgetWindow("ghost");
  check(
    "A8 SharedProcessGate.forgetWindow unknown window is a logged no-op",
    logs.some((l) => l.includes("xwindow forget (window=ghost: window gone)")) && gate.snapshot().busy === 0,
    logs.join(" | "),
  );
}
{
  const logs: string[] = [];
  const gate = new SharedProcessGate((l) => logs.push(l));
  await gate.beginRender("w1", "render1");
  let granted = false;
  const p = gate.acquireDialog("w2", "ask").then(() => {
    granted = true;
  });
  gate.forgetWindow("w1");
  await p;
  check(
    "A9 SharedProcessGate.forgetWindow busy-only window frees the queued dialog",
    granted &&
      gate.snapshot().busy === 0 &&
      gate.snapshot().showing?.window === "w2" &&
      logs.some((l) => l.includes("xwindow forget busy=1")),
    logs.join(" | "),
  );
  await gate.releaseDialog("w2", "ask");
}
{
  let endCalls = 0;
  const backend: ProcessGateBackend = {
    beginRender: async () => {},
    endRender: async () => {
      endCalls++;
    },
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const logs: string[] = [];
  const gate = new DialogGate((l) => logs.push(l), backend, "project-1", { retryDelaysMs: [0] });
  await gate.endRender("never-begun");
  check(
    "A10 DialogGate.endRender unbalanced never calls the backend end",
    endCalls === 0 && logs.some((l) => l.includes("without a matching begin (busy=0)")),
    `endCalls=${endCalls} logs=${logs.join(" | ")}`,
  );
}
{
  let beginCalls = 0;
  const backend: ProcessGateBackend = {
    beginRender: async () => {
      beginCalls++;
      if (beginCalls === 1) throw new Error("ipc blip");
    },
    endRender: async () => {},
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const logs: string[] = [];
  const gate = new DialogGate((l) => logs.push(l), backend, "project-1", { retryDelaysMs: [0] });
  let ran = 0;
  const value = await gate.withRender("figure-svg", async () => {
    ran++;
    return "drawn";
  });
  check(
    "A11 DialogGate backend begin transient failure recovers on retry, fn runs once",
    value === "drawn" &&
      ran === 1 &&
      beginCalls === 2 &&
      logs.some((l) => l.includes("recovered on retry 1")),
    `beginCalls=${beginCalls} ran=${ran} logs=${logs.join(" | ")}`,
  );
}
{
  let endCalls = 0;
  const backend: ProcessGateBackend = {
    beginRender: async () => {},
    endRender: async () => {
      endCalls++;
      throw new Error("ipc down");
    },
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const logs: string[] = [];
  const gate = new DialogGate((l) => logs.push(l), backend, "project-1", {
    retryDelaysMs: [],
    watchdogMs: 1,
    watchdogMaxAttempts: 2,
  });
  await gate.withRender("figure-svg", async () => {});
  const gaveUp = await new Promise<boolean>((resolve) => {
    const timer = setInterval(() => {
      if (logs.some((l) => l.includes("watchdog giving up after 2 attempts"))) {
        clearInterval(timer);
        resolve(true);
      }
    }, 5);
    setTimeout(() => {
      clearInterval(timer);
      resolve(false);
    }, 2000);
  });
  check(
    "A12 DialogGate watchdog gives up loudly after max attempts on a dead backend end",
    gaveUp && endCalls >= 3,
    `endCalls=${endCalls} logs=${logs.join(" | ")}`,
  );
}
{
  const shared = new SharedProcessGate(noopLog);
  const withSnap = new DialogGate(noopLog, shared, "project-1");
  const plain: ProcessGateBackend = {
    beginRender: async () => {},
    endRender: async () => {},
    acquireDialog: async () => {},
    releaseDialog: async () => {},
  };
  const withoutSnap = new DialogGate(noopLog, plain, "project-1");
  check(
    "A13 DialogGate.snapshot().process only when the backend carries snapshot()",
    withSnap.snapshot().process?.busy === 0 && withoutSnap.snapshot().process === undefined,
  );
}
{
  const shared = new SharedProcessGate(noopLog);
  const logs: string[] = [];
  const gate = new DialogGate((l) => logs.push(l), shared, "project-1");
  gate.setProcessGate(null);
  const answer = await gate.runDialog("alert", async () => "Ok");
  check(
    "A14 DialogGate.setProcessGate(null) detaches: dialogs run per-window only",
    answer === "Ok" &&
      shared.snapshot().showing === null &&
      shared.snapshot().queued.length === 0 &&
      logs.some((l) => l.includes("xwindow detached")),
    logs.join(" | "),
  );
}
{
  const inner = new SharedProcessGate(noopLog);
  let acquires = 0;
  let releases = 0;
  const backend: ProcessGateBackend = {
    beginRender: (w, l, o) => inner.beginRender(w, l, o),
    endRender: (w, l, o) => inner.endRender(w, l, o),
    acquireDialog: async (w, l) => {
      acquires++;
      return inner.acquireDialog(w, l);
    },
    releaseDialog: async (w, l, id) => {
      releases++;
      return inner.releaseDialog(w, l, id);
    },
  };
  const gate = new DialogGate(noopLog, backend, "project-1");
  const skippedAnswer = await gate.runDialog("msg", async () => "in-gate", { skipProcessAcquire: true });
  const normalAnswer = await gate.runDialog("alert", async () => "normal");
  check(
    "A15 DialogGate skipProcessAcquire never acquires; normal dialog acquires once",
    skippedAnswer === "in-gate" &&
      normalAnswer === "normal" &&
      acquires === 1 &&
      releases === 1,
    `acquires=${acquires} releases=${releases}`,
  );
}
{
  const inner = new SharedProcessGate(noopLog);
  const releaseArgs: [string, string, number | undefined][] = [];
  const backend: ProcessGateBackend = {
    beginRender: (w, l, o) => inner.beginRender(w, l, o),
    endRender: (w, l, o) => inner.endRender(w, l, o),
    acquireDialog: (w, l) => inner.acquireDialog(w, l),
    releaseDialog: async (w, l, id) => {
      releaseArgs.push([w, l, id]);
      return inner.releaseDialog(w, l, id);
    },
  };
  const gate = new DialogGate(noopLog, backend, "project-1");
  let caught = "";
  try {
    await gate.runDialog("boom", async () => {
      throw new Error("sheet died");
    });
  } catch (err) {
    caught = err instanceof Error ? err.message : String(err);
  }
  const after = await gate.runDialog("next", async () => "fine");
  check(
    "A16 DialogGate throwing show rejects, releases slot by id, next dialog proceeds",
    caught === "sheet died" &&
      releaseArgs.length === 2 &&
      releaseArgs[0]?.[1] === "boom" &&
      typeof releaseArgs[0]?.[2] === "number" &&
      after === "fine" &&
      inner.snapshot().showing === null,
    `caught=${caught} releases=${JSON.stringify(releaseArgs)}`,
  );
}

// ── B: compensation edges (validate/invert/parsers/estimator) ───────────
{
  const a = unappliedCompensationState();
  a.fluorochromes.push("MUTATED");
  a.spillover.push([1]);
  const b = unappliedCompensationState();
  check(
    "B1 unappliedCompensationState exact shape, fresh arrays per call",
    eq(b, { fluorochromes: [], spillover: [], inverse: [], source: "file", applied: false }) &&
      b.fluorochromes.length === 0 &&
      b.spillover.length === 0 && b.inverse.length === 0,
    JSON.stringify(b),
  );
}
throwsCheck("B2 validateSpillover empty fluorochrome list refuses", () => validateSpillover([], [], ["FITC"]), /at least one fluorochrome/);
throwsCheck(
  "B3 validateSpillover repeated fluorochrome refuses",
  () => validateSpillover(["FITC", "FITC"], [[1, 0], [0, 1]], ["FITC"]),
  /must not repeat a fluorochrome/,
);
throwsCheck(
  "B4 validateSpillover row-count mismatch refuses",
  () => validateSpillover(["FITC", "PE"], [[1]], ["FITC", "PE"]),
  /must be square over its 2 fluorochromes: got 1 rows/,
);
throwsCheck(
  "B5 validateSpillover fluorochrome outside the sample refuses",
  () => validateSpillover(["APC"], [[1]], ["FITC"]),
  /is not a parameter of this sample/,
);
throwsCheck(
  "B6 validateSpillover singular matrix refuses via the inverse",
  () => validateSpillover(["FITC", "PE"], [[1, 1], [1, 1]], ["FITC", "PE"]),
  /must not be singular/,
);
{
  const swap = invertMatrix([[0, 1], [1, 0]]);
  const one = invertMatrix([[4]]);
  const a3 = [[2, 1, 0], [1, 3, 1], [0, 1, 2]];
  const inv3 = invertMatrix(a3);
  let prodOk = true;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let s = 0;
      for (let k = 0; k < 3; k++) s += a3[i]![k]! * inv3[k]![j]!;
      if (Math.abs(s - (i === j ? 1 : 0)) > 1e-12) prodOk = false;
    }
  }
  check(
    "B7 invertMatrix 1x1 value, pivot-swap self-inverse, 3x3 product is identity",
    eq(one, [[0.25]]) &&
      eq(swap, [[0, 1], [1, 0]]) &&
      prodOk,
    JSON.stringify({ one, swap }),
  );
}
{
  const parsed = parseSpilloverKeyword(" 2 , FITC , PE , 1 , 0.1 , 0.05 , 1 ");
  check(
    "B8 parseSpilloverKeyword trims field whitespace",
    eq(parsed, { fluorochromes: ["FITC", "PE"], matrix: [[1, 0.1], [0.05, 1]] }),
    JSON.stringify(parsed),
  );
}
throwsCheck(
  "B9 parseSpilloverKeyword field-count mismatch refuses with both counts",
  () => parseSpilloverKeyword("2,FITC,PE,1,0,1"),
  /must hold 7 comma-separated fields: got 6/,
);
throwsCheck(
  "B10 parseSpilloverKeyword repeated fluorochrome refuses",
  () => parseSpilloverKeyword("2,FITC,FITC,1,0,0,1"),
  /must not repeat a fluorochrome/,
);
throwsCheck(
  "B11 parseSpilloverKeyword Infinity value refuses as non-finite",
  () => parseSpilloverKeyword("1,FITC,Infinity"),
  /only finite numbers/,
);
throwsCheck(
  "B12 parseSpilloverKeyword zero size refuses as a size error",
  () => parseSpilloverKeyword("0,FITC,1"),
  /must start with its size/,
);
throwsCheck(
  "B13 parseSpilloverKeyword negative size refuses as a size error",
  () => parseSpilloverKeyword("-1,FITC,1"),
  /must start with its size/,
);
throwsCheck(
  "B14 parseSpilloverCsv too few data rows refuses with counts",
  () => parseSpilloverCsv(",FITC,PE\nFITC,1,0\n"),
  /needs 2 data rows: got 1/,
);
throwsCheck(
  "B15 parseSpilloverCsv repeated header fluorochrome refuses",
  () => parseSpilloverCsv(",FITC,FITC\nFITC,1,0\nFITC,0,1"),
  /must not repeat a fluorochrome/,
);
throwsCheck(
  "B16 parseSpilloverCsv non-numeric cell refuses as non-finite",
  () => parseSpilloverCsv(",FITC,PE\nFITC,abc,0\nPE,0,1"),
  /only finite numbers/,
);
throwsCheck(
  "B17 parseSpilloverCsv short labelled row refuses with expected width",
  () => parseSpilloverCsv(",FITC,PE\nFITC,1\nPE,0,1"),
  /must hold 2 values: got 1/,
);
throwsCheck(
  "B18 parseSpilloverCsv header-only text refuses",
  () => parseSpilloverCsv(",FITC,PE\n"),
  /needs a header row and at least one data row/,
);
throwsCheck(
  "B19 compensateFluorochromeColumns missing fluorochrome column refuses by name",
  () =>
    compensateFluorochromeColumns([new Float32Array([1, 2])], ["Time", "CD4"], ["CD4"], [[1]]),
  /needs a column for fluorochrome/,
);
{
  const timeRaw = new Float32Array([9, 10]);
  const out = compensateColumns([timeRaw, [100, 200]], ["Time", "CD4"], ["CD4"], [[2]]);
  const passthroughIsCopy = out[0] !== timeRaw;
  out[0]![0] = 999;
  check(
    "B20 compensateColumns passthrough is a copy; plain-array input compensates to f32",
    passthroughIsCopy &&
      timeRaw[0] === 9 &&
      out[1] instanceof Float32Array &&
      out[1]![0] === 50 &&
      out[1]![1] === 100,
    `timeRaw0=${timeRaw[0]} out1=${Array.from(out[1] ?? [])}`,
  );
}
throwsCheck(
  "B21 estimateSpilloverFromControls empty fluorochrome list refuses",
  () => estimateSpilloverFromControls([], []),
  /at least one fluorochrome/,
);
throwsCheck(
  "B22 estimateSpilloverFromControls repeated fluorochrome refuses",
  () => estimateSpilloverFromControls(["FL1", "FL1"], []),
  /must not repeat a fluorochrome/,
);
throwsCheck(
  "B23 estimateSpilloverFromControls short unstained control refuses",
  () => estimateSpilloverFromControls(["FL1", "FL2"], [], [[0, 0]]),
  /needs 2 columns \(one per fluorochrome\): got 1/,
);
throwsCheck(
  "B24 estimateSpilloverFromControls foreign control fluorochrome refuses",
  () => estimateSpilloverFromControls(["FL1"], [{ fluorochrome: "FL9", columns: [[1]] }]),
  /is not in the fluorochrome list/,
);
throwsCheck(
  "B25 estimateSpilloverFromControls duplicate controls refuse",
  () =>
    estimateSpilloverFromControls(["FL1"], [
      { fluorochrome: "FL1", columns: [[100]] },
      { fluorochrome: "FL1", columns: [[200]] },
    ]),
  /Two compensation controls stain for/,
);
throwsCheck(
  "B26 estimateSpilloverFromControls wrong control column count refuses",
  () => estimateSpilloverFromControls(["FL1"], [{ fluorochrome: "FL1", columns: [[1], [2]] }]),
  /control needs 1 columns \(one per fluorochrome\): got 2/,
);
throwsCheck(
  "B27 estimateSpilloverFromControls empty control column refuses (no finite events)",
  () => estimateSpilloverFromControls(["FL1"], [{ fluorochrome: "FL1", columns: [[]] }]),
  /holds no finite events/,
);
throwsCheck(
  "B28 estimateSpilloverFromControls primary exactly at background refuses",
  () =>
    estimateSpilloverFromControls(["FL1"], [{ fluorochrome: "FL1", columns: [[10, 10]] }], [[10, 10]]),
  /does not clear the unstained background/,
);
{
  const fluors = ["FL1"];
  const est = estimateSpilloverFromControls(fluors, [{ fluorochrome: "FL1", columns: [[100, 100]] }]);
  est.fluorochromes[0] = "MUTATED";
  check(
    "B29 estimateSpilloverFromControls returns a copy of the fluorochrome list",
    fluors[0] === "FL1" && est.matrix[0]?.[0] === 1,
    JSON.stringify(est),
  );
}

// ── C: gating tree ops ────────────────────────────────────────────────
const pop = (id: string, extra: Partial<FlowPopulationRef> = {}): FlowPopulationRef => ({
  id,
  name: id.toUpperCase(),
  parentId: null,
  ...extra,
});
{
  const range: FlowPopulationPredicate = { kind: "range", param: "FSC", min: 1, max: 5 };
  const tree = [pop("root")];
  const out = createPopulation(tree, pop("a", { parentId: "root", predicate: range }));
  const added = out[out.length - 1]!;
  const copied = added.predicate !== range;
  if (added.predicate?.kind === "range") added.predicate.min = 999;
  check(
    "C1 createPopulation copies the predicate and leaves the input list untouched",
    copied && range.min === 1 && tree.length === 1 && out[0] === tree[0],
    `range.min=${range.min}`,
  );
}
{
  const tree: FlowPopulationRef[] = [
    pop("root"),
    pop("a", { parentId: "root", predicate: { kind: "range", param: "FSC", max: 10 } }),
    pop("b", { parentId: "root" }),
  ];
  const out = renamePopulation(tree, "a", "Renamed");
  check(
    "C2 renamePopulation replaces only the named entry (siblings keep identity)",
    out[0] === tree[0] &&
      out[2] === tree[2] &&
      out[1] !== tree[1] &&
      out[1]?.name === "Renamed" &&
      out[1]?.id === "a" &&
      out[1]?.predicate === tree[1]?.predicate &&
      tree[1]?.name === "A",
  );
}
{
  const tree = [pop("root"), pop("a", { parentId: "root" }), pop("b", { parentId: "a" })];
  throwsCheck(
    "C3 reparentPopulation into own descendant refuses as a cycle",
    () => reparentPopulation(tree, "root", "b"),
    /would create a gating cycle/,
  );
  throwsCheck(
    "C4 reparentPopulation under itself refuses as a cycle",
    () => reparentPopulation(tree, "a", "a"),
    /would create a gating cycle/,
  );
}
{
  const tree = [pop("root"), pop("a", { parentId: "root" }), pop("b", { parentId: "a" })];
  check(
    "C5 deletePopulation of the root deletes the whole tree",
    deletePopulation(tree, "root").length === 0,
  );
}
throwsCheck(
  "C6 validateGatingTree duplicate population ids refuse",
  () => validateGatingTree([pop("x"), pop("x")]),
  /Duplicate population id "x"/,
);
throwsCheck(
  "C7 validateGatingTree boolean-operand cycle refuses",
  () =>
    validateGatingTree([
      pop("a", { predicate: { kind: "boolean", op: "not", populationIds: ["b"] } }),
      pop("b", { predicate: { kind: "boolean", op: "not", populationIds: ["a"] } }),
    ]),
  /Gating cycle at population/,
);
throwsCheck(
  "C8 validateGatingTree self-parent refuses as a cycle",
  () => validateGatingTree([pop("x", { parentId: "x" })]),
  /Gating cycle at population/,
);
// ── D: updates TS edges ─────────────────────────────────────────────────
{
  strictEqual(getUpdateStatus(), null);
  let l1 = 0;
  let l2 = 0;
  const unsub1 = subscribeUpdateStatus(() => {
    l1++;
  });
  const unsub2 = subscribeUpdateStatus(() => {
    l2++;
  });
  setUpdateStatus("Downloading Titer 9.9.9…");
  const afterSet = l1 === 1 && l2 === 1 && getUpdateStatus() === "Downloading Titer 9.9.9…";
  setUpdateStatus("Downloading Titer 9.9.9…");
  const afterSame = l1 === 1 && l2 === 1;
  unsub1();
  setUpdateStatus(null);
  const afterUnsub = l1 === 1 && l2 === 2 && getUpdateStatus() === null;
  setUpdateStatus(null);
  check("D1 update-status subscribe/notify/same-value/unsubscribe", afterSet && afterSame && afterUnsub, `l1=${l1} l2=${l2}`);
  let afterThrow = 0;
  const unsubThrow = subscribeUpdateStatus(() => {
    throw new Error("listener boom");
  });
  const unsubAfter = subscribeUpdateStatus(() => {
    afterThrow++;
  });
  let propagated = "";
  try {
    setUpdateStatus("next");
  } catch (err) {
    propagated = err instanceof Error ? err.message : String(err);
  }
  const stateFirst = getUpdateStatus() === "next" && propagated === "listener boom" && afterThrow === 0;
  unsubThrow();
  unsubAfter();
  unsub2();
  setUpdateStatus(null);
  check(
    "D2 update-status listener throw: state set first, error propagates, later listeners skipped",
    stateFirst && getUpdateStatus() === null,
    `propagated=${propagated} afterThrow=${afterThrow}`,
  );
}
{
  const published = "2026-01-01T00:00:00.000Z";
  const at = Date.parse(published);
  check(
    "D3 isUpdateOfferable boundary: 1ms before delay ends is false, at the instant is true",
    isUpdateOfferable(published, at + UPDATE_OFFER_DELAY_MS - 1) === false &&
      isUpdateOfferable(published, at + UPDATE_OFFER_DELAY_MS) === true,
  );
}
const listingWith = (versions: [string, string][]): MarketplaceListing => ({
  id: "demo",
  name: "Demo",
  version: "1.0.0",
  apiVersion: "1",
  author: "Tester",
  license: "MIT",
  downloadUrl: "https://example.invalid/demo.zip",
  sha256: "0".repeat(64),
  versions: versions.map(([version, publishedAt]) => ({
    version,
    publishedAt,
    changelog: "",
    downloadUrl: "https://example.invalid/demo.zip",
    sha256: "0".repeat(64),
  })),
});
{
  const old = "2026-01-01T00:00:00.000Z";
  const now = Date.parse(old) + UPDATE_OFFER_DELAY_MS + 1000;
  const recent = new Date(now).toISOString();
  check(
    "D4 availableUpdateFor unparseable installed version offers nothing",
    availableUpdateFor(listingWith([["1.1.0", old]]), "not-a-version", null, now) === null,
  );
  check(
    "D5 availableUpdateFor skips unparseable version entries",
    availableUpdateFor(listingWith([["junk", old], ["1.1.0", old]]), "1.0.0", null, now) === "1.1.0",
  );
  check(
    "D6 availableUpdateFor pin equal to newest still offers it",
    availableUpdateFor(listingWith([["1.1.0", old]]), "1.0.0", "1.1.0", now) === "1.1.0",
  );
  check(
    "D7 availableUpdateFor version tie keeps the first entry (recent first blocks, old first offers)",
    availableUpdateFor(listingWith([["1.1.0", recent], ["1.1.0", old]]), "1.0.0", null, now) === null &&
      availableUpdateFor(listingWith([["1.1.0", old], ["1.1.0", recent]]), "1.0.0", null, now) === "1.1.0",
  );
}

console.log(`\nplane22/c: ${passed} passed / ${failed} failed / ${skipped} skipped`);
if (failed > 0) {
  console.log("failures:\n" + failures.map((f) => ` - ${f}`).join("\n"));
}
process.exit(failed > 0 ? 1 : 0);
