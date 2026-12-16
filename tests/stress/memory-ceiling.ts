// L8 — memory ceiling pins (stress/memory-ceiling).
// Standalone: node --import tsx tests/stress/memory-ceiling.ts
// Behavior pins, not timing: the retained-bytes estimator's sharing
// discrimination, the bytes trim's keep/drop guarantees, the reducer's
// loud undo-shortening notice, and tab-close cache eviction.
//
// Base (origin/main) fails: trimUndoPastBytes/undoRetainedBytes do not
// exist, the reducer never sets undoNotice, and closeTab evicts nothing
// (hasCachedTableDataset stays true, the stats result promise is reused).
// Sweep 128 pins (intermediate bytes budget, excluded/background
// charging, MAX_UNDO silence) fail on f9a5c271 by code reading.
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

  // Sweep 128: excluded marks / cell backgrounds only history holds are
  // charged (an exclude-only edit shares every row array). 1000 marks
  // at ~40 B, 500 background entries at ~56 B, on top of the outer.
  const marks = Array.from({ length: 1000 }, (_, i) => `${i},1`);
  const withMarks: TableData = { columns: v0.columns, rows: v0.rows.slice(), excluded: marks };
  eq(
    "excluded-only version charges its marks",
    undoRetainedBytes([stepOf("e0", withMarks)], [], contentOf(sharesAll)),
    ROWS * 8 + 1000 * 40,
  );
  // The same marks array still live charges nothing.
  const liveMarks: TableData = { columns: v0.columns, rows: v0.rows.slice(), excluded: marks };
  eq(
    "marks shared with live charge nothing",
    undoRetainedBytes([stepOf("e0", withMarks)], [], contentOf(liveMarks)),
    ROWS * 8,
  );
  // Two retained versions sharing one marks array charge it once.
  const withMarks2: TableData = { columns: v0.columns, rows: v0.rows.slice(), excluded: marks };
  eq(
    "marks shared by retained versions charge once",
    undoRetainedBytes([stepOf("e0", withMarks), stepOf("e1", withMarks2)], [], contentOf(sharesAll)),
    ROWS * 8 * 2 + 1000 * 40,
  );
  const backgrounds: NonNullable<TableData["cellBackgrounds"]> = {};
  for (let i = 0; i < 500; i++) backgrounds[`${i},1`] = "yellow";
  const withBackgrounds: TableData = { columns: v0.columns, rows: v0.rows.slice(), cellBackgrounds: backgrounds };
  eq(
    "background-only version charges its entries",
    undoRetainedBytes([stepOf("e0", withBackgrounds)], [], contentOf(sharesAll)),
    ROWS * 8 + 500 * 56,
  );
  const liveBackgrounds: TableData = { columns: v0.columns, rows: v0.rows.slice(), cellBackgrounds: backgrounds };
  eq(
    "backgrounds shared with live charge nothing",
    undoRetainedBytes([stepOf("e0", withBackgrounds)], [], contentOf(liveBackgrounds)),
    ROWS * 8,
  );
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
  // Sweep 128: an intermediate budget drops only enough oldest steps
  // to meet it. Every wholesale version costs the same (identical
  // shape), so a budget of exactly three versions keeps the newest 3.
  const oneVersion = undoRetainedBytes([stepOf("w4", whole[4])], [], contentOf(whole[5]));
  eq(
    "budget fitting exactly 3 wholesale versions keeps newest 3",
    labels(trimUndoPastBytes(pastWhole, [], contentOf(whole[5]), oneVersion * 3)),
    "w2,w3,w4",
  );
  eq(
    "budget fitting exactly 4 wholesale versions keeps newest 4",
    labels(trimUndoPastBytes(pastWhole, [], contentOf(whole[5]), oneVersion * 4)),
    "w1,w2,w3,w4",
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

// ── 3b. Sweep 128: the ordinary 100-step cap does not announce ──────────
{
  let s = reducer(makeInitialState(), {
    type: "load",
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "T",
        parentId: null,
        tableType: "xy",
        data: { columns: ["", "X"], rows: [[null, "0"]] },
      },
    },
    rootOrder: ["t1"],
    childOrder: {},
    activeNodeId: "t1",
    filePath: null,
  });
  for (let i = 1; i <= 101; i++)
    s = reducer(s, {
      type: "updateTable",
      id: "t1",
      data: { columns: ["", "X"], rows: [[null, String(i)]] },
      label: "Edit",
    });
  eq("101 small edits cap history at MAX_UNDO", s.past.length, 100);
  eq("101 small edits raise no memory notice", s.undoNotice ?? null, null);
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
