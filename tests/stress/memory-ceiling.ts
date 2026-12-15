// L8 — memory ceiling pins (stress/memory-ceiling).
// Standalone: node --import tsx tests/stress/memory-ceiling.ts
// Behavior pins, not timing: the retained-bytes estimator's sharing
// discrimination, the bytes trim's keep/drop guarantees, the reducer's
// loud undo-shortening notice, and tab-close cache eviction.
//
// Base (origin/main) fails: trimUndoPastBytes/undoRetainedBytes do not
// exist, the reducer never sets undoNotice, and closeTab evicts nothing
// (hasCachedTableDataset stays true, the stats result promise is reused).
import { readFileSync } from "node:fs";
import {
  makeInitialState,
  makeInitialTabsState,
  reducer,
  tabsReducer,
  trimUndoPastBytes,
  undoRetainedBytes,
  UNDO_RETAINED_CELLS_MAX,
} from "../../src/store/use-project-store";
type Step = Parameters<typeof trimUndoPastBytes>[0][number];
type Content = Parameters<typeof trimUndoPastBytes>[2];
import { hasCachedTableDataset, readTable } from "../../src/lib/dataset";
import { recentTableVersionCount } from "../../src/lib/table-diff";
import { writeBlock } from "../../src/views/tables/table-data";
import { runAnalysis } from "../../src/stats";
import type { TableData } from "../../src/store/types";

let failures = 0;
function check(name: string, cond: boolean, detail = "") {
  if (cond) console.log(`ok - ${name}`);
  else {
    failures++;
    console.log(`FAIL - ${name}${detail ? ` (${detail})` : ""}`);
  }
}
const eq = (name: string, got: unknown, want: unknown) =>
  check(name, got === want, `got ${String(got)}, want ${String(want)}`);

// ── Fixtures ─────────────────────────────────────────────────────────────
const ROWS = 100;
const cell = (tag: string, r: number, c: number) => `${tag}${r}:${c}:${"x".repeat(10)}`;
function version(tag: string, sharedRows?: TableData["rows"]): TableData {
  const rows: TableData["rows"] = Array.from({ length: ROWS }, (_, r) => {
    if (sharedRows && r !== 50) return sharedRows[r];
    return [null, cell(tag, r, 1), cell(tag, r, 2)];
  });
  return { columns: ["", "X", "Y1"], rows };
}
const contentOf = (data: TableData): Content => ({
  nodes: { t: { id: "t", type: "table", name: "T", parentId: null, tableType: "xy", data } },
  rootOrder: ["t"],
  childOrder: {},
});
const stepOf = (label: string, data: TableData): Step => ({ label, content: contentOf(data) });
const labels = (steps: Step[]) => steps.map((s) => s.label).join(",");

// ── 1. The estimator charges outers always, rows only when unshared ──────
{
  const v0 = version("a");
  const sharesAll: TableData = { columns: v0.columns, rows: v0.rows.slice() };
  const sharesOneOff = version("b", v0.rows); // 99 shared, row 50 fresh
  const wholesale = version("c");
  eq("shared-outer-only retained is exactly the outer array", undoRetainedBytes([stepOf("e0", v0)], [], contentOf(sharesAll)), ROWS * 8);
  const oneOff = undoRetainedBytes([stepOf("e0", v0)], [], contentOf(sharesOneOff));
  check("one changed row charges that row, not the table", oneOff > ROWS * 8 && oneOff < ROWS * 8 * 4, `got ${oneOff}`);
  const whole = undoRetainedBytes([stepOf("e0", v0)], [], contentOf(wholesale));
  check("wholesale successor charges every row", whole > oneOff * 10, `whole=${whole} oneOff=${oneOff}`);
  // A version held by two steps counts once (distinct versions only).
  eq(
    "shared version counted once",
    undoRetainedBytes([stepOf("e0", v0), stepOf("e0b", v0)], [], contentOf(wholesale)),
    undoRetainedBytes([stepOf("e0", v0)], [], contentOf(wholesale)),
  );
  // Live versions never count.
  eq("live version retained is zero", undoRetainedBytes([stepOf("e0", v0)], [], contentOf(v0)), 0);
}

// ── 2. Bytes trim: sharing keeps steps, wholesale drops oldest ───────────
{
  const chain: TableData[] = [version("v0")];
  for (let i = 1; i <= 5; i++) chain.push(version(`v${i}`, chain[i - 1].rows));
  const pastShared = chain.slice(0, 5).map((d, i) => stepOf(`e${i}`, d));
  const liveShared = contentOf(chain[5]);
  // Budget fits five outers + five changed rows, with room to spare.
  eq("shared chain survives a small bytes budget intact", labels(trimUndoPastBytes(pastShared, [], liveShared, ROWS * 8 * 12)), "e0,e1,e2,e3,e4");

  const whole: TableData[] = Array.from({ length: 6 }, (_, i) => version(`w${i}`));
  const pastWhole = whole.slice(0, 5).map((d, i) => stepOf(`w${i}`, d));
  const trimmed = trimUndoPastBytes(pastWhole, [], contentOf(whole[5]), ROWS * 8 * 12);
  eq("wholesale chain drops to the newest step only", labels(trimmed), "w4");
  eq("newest step survives even a 1-byte budget", labels(trimUndoPastBytes(pastWhole, [], contentOf(whole[5]), 1)), "w4");
  check(
    "trimmed wholesale history is within budget or single-step",
    trimmed.length === 1 || undoRetainedBytes(trimmed, [], contentOf(whole[5])) <= ROWS * 8 * 12,
  );
}

// ── 3. Reducer: cells budget shortens history loudly, load clears it ─────
{
  const rows = 200_000; // 600k cells per version; 32M budget keeps 53 steps
  let data: TableData = {
    columns: ["", "X", "Y1"],
    rows: Array.from({ length: rows }, (_, r) => [null, String(r), String(r * 2)]),
  };
  let s = reducer(makeInitialState(), {
    type: "load",
    nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data } },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: "t1",
    filePath: null,
  });
  data = writeBlock(data, 0, 2, [["1"]], "xy");
  s = reducer(s, { type: "updateTable", id: "t1", data, label: "Edit" });
  eq("no notice while history fits", s.undoNotice ?? null, null);
  for (let i = 1; i < 60; i++) {
    data = writeBlock(data, i, 2, [[String(1000 + i)]], "xy");
    s = reducer(s, { type: "updateTable", id: "t1", data, label: "Edit" });
  }
  const keep = Math.floor(UNDO_RETAINED_CELLS_MAX / (rows * 3));
  eq("cells budget caps retained steps at 53", s.past.length, keep);
  check("shortening is announced on the state", !!s.undoNotice && s.undoNotice.includes("Undo history shortened"), s.undoNotice ?? "");
  check("notice names the kept depth", !!s.undoNotice && s.undoNotice.includes(`${s.past.length} step`), s.undoNotice ?? "");
  // Undo still works within the kept window.
  const before = s.nodes.t1.data;
  s = reducer(s, { type: "undo" });
  check("undo inside the kept window still lands", s.nodes.t1.data !== before && s.past.length === keep - 1);
  // A fresh load clears the notice with the stacks.
  s = reducer(s, {
    type: "load",
    nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data: { columns: ["", "X"], rows: [[null, "1"]] } } },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: "t1",
    filePath: null,
  });
  eq("load clears the notice", s.undoNotice ?? null, null);
  eq("load clears the stacks", s.past.length + s.future.length, 0);
}

// ── 4. Closing a tab evicts its derived caches (no load dispatch) ────────
{
  const data: TableData = {
    columns: ["", "X", "Y1"],
    rows: Array.from({ length: 50 }, (_, r) => [null, String(r), String(r * 2)]),
  };
  let tabs = makeInitialTabsState();
  const tabId = tabs.activeId;
  tabs = tabsReducer(tabs, {
    type: "applyToTab",
    tabId,
    action: {
      type: "load",
      nodes: { t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "xy", data } },
      rootOrder: ["t1"],
      childOrder: {},
      activeNodeId: "t1",
      filePath: null,
    },
  });
  readTable(data);
  eq("dataset cached while the tab is open", hasCachedTableDataset(data), true);
  const recentBefore = recentTableVersionCount();
  check("diff registry remembers the read version", recentBefore >= 1, `count=${recentBefore}`);
  const p1 = runAnalysis("descriptive-statistics", data);
  tabs = tabsReducer(tabs, { type: "closeTab", id: tabId });
  eq("dataset evicted on tab close", hasCachedTableDataset(data), false);
  check("diff registry forgets the closed tab's version", recentTableVersionCount() < recentBefore, `count=${recentTableVersionCount()}`);
  const p2 = runAnalysis("descriptive-statistics", data);
  check("stats results evicted on tab close (fresh run, not the cached promise)", p2 !== p1);
  // Eviction is memo invalidation only: the version re-reads identically.
  eq("version re-reads after eviction", readTable(data).columns.length, 2);
  await Promise.all([p1, p2]);
}

// ── 5. Loud surfaces carry the notice ─────────────────────────────────────
{
  const statusBar = readFileSync(new URL("../../src/components/status-bar.tsx", import.meta.url), "utf8");
  check("status bar renders the undo notice", statusBar.includes("undo-notice") && statusBar.includes("undoNotice"));
  const publish = readFileSync(new URL("../../src/store/mcp-publish.ts", import.meta.url), "utf8");
  check("MCP snapshot publishes the undo notice", publish.includes("undoNotice: s.undoNotice ?? null"));
}

if (failures) {
  console.log(`\n${failures} memory-ceiling pin(s) FAILED`);
  process.exit(1);
}
console.log("\nmemory-ceiling pins passed");
