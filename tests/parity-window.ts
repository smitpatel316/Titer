import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_PRINT_SETTINGS, printPageCss } from "../src/lib/print-settings";
import { executeActivateTab, executeOpenTab, type TabsJobDeps } from "../src/store/mcp-tabs";
import { DEFAULT_GRAPH_OPTIONS, type TableData } from "../src/store/types";
import { makeInitialTabsState, tabInfos, tabsReducer } from "../src/store/use-project-store";
import { toHTMLTable, toTSV } from "../src/views/tables/table-data";

export async function checkProjectTabDuplicate() {
  let tabs = makeInitialTabsState();
  const originalId = tabs.activeId;
  tabs = tabsReducer(tabs, {
    type: "load", filePath: "/projects/Experiment.hlx", activeNodeId: "analysis", rootOrder: ["table"],
    childOrder: { table: ["analysis", "graph"] },
    nodes: {
      table: { id: "table", type: "table", name: "Experiment", parentId: null, tableType: "column",
        data: { columns: ["Title", "A"], rows: [[null, "10"]] } },
      analysis: { id: "analysis", type: "analysis", name: "Compare", parentId: "table" },
      graph: { id: "graph", type: "graph", name: "Show", parentId: "table",
        graphOptions: { ...DEFAULT_GRAPH_OPTIONS, sigAnalysisId: "analysis", sigAnalysisIds: ["analysis"] } },
    },
  });
  const original = tabs.tabs[originalId];
  const deps: TabsJobDeps = {
    getTabEntries: () => tabInfos(tabs),
    openTab: (duplicate) => {
      tabs = tabsReducer(tabs, { type: "openTab", id: "copy", duplicate });
      return "copy";
    },
  };
  const outcome = await executeOpenTab(job("open-tab", { duplicate_active: true }), deps);
  assert.equal(outcome.result.title, "Experiment copy");
  assert.equal(tabs.tabs[originalId], original);
  assert.equal(tabs.activeId, "copy");
  assert.equal(tabs.tabs.copy.filePath, null);
  assert.equal(tabs.tabs.copy.isDirty, true);
  assert.deepEqual(tabs.tabs.copy.nodes.table.data, original.nodes.table.data);
  assert.notEqual(tabs.tabs.copy.nodes.table.data, original.nodes.table.data);
  const analysisId = tabs.tabs.copy.activeNodeId;
  assert.ok(analysisId && analysisId !== "analysis");
  assert.equal(tabs.tabs.copy.nodes[analysisId].type, "analysis");
  assert.deepEqual(tabs.tabs.copy.childOrder.table, [analysisId, "graph"]);
  assert.equal(tabs.tabs.copy.nodes.graph.graphOptions?.sigAnalysisId, analysisId);
  assert.deepEqual(tabs.tabs.copy.nodes.graph.graphOptions?.sigAnalysisIds, [analysisId]);
  assert.equal(original.nodes.graph.graphOptions?.sigAnalysisId, "analysis");
  assert.match(readFileSync("src/app-menu.ts", "utf8"), /text: "Duplicate".*openTab\(true\)/);
}

const job = (action: string, args: unknown) => ({
  job_id: `window-test-${action}`, project_id: "project-1", action, args, status: "queued",
});

export async function checkProjectTabCycling() {
  let tabs = makeInitialTabsState();
  const first = tabs.activeId;
  const deps: TabsJobDeps = {
    getTabEntries: () => tabInfos(tabs),
    activateTab: (id) => { tabs = tabsReducer(tabs, { type: "activateTab", id }); },
  };
  tabs = tabsReducer(tabs, { type: "openTab", id: "second" });
  await executeActivateTab(job("activate-tab", { direction: "next" }), deps);
  assert.equal(tabs.activeId, first);
  await executeActivateTab(job("activate-tab", { direction: "previous" }), deps);
  assert.equal(tabs.activeId, "second");
  await executeActivateTab(job("activate-tab", { tab_id: first }), deps);
  assert.equal(tabs.activeId, first);
  await assert.rejects(executeActivateTab(job("activate-tab", { tab_id: first, direction: "next" }), deps), /either/);
  const menu = readFileSync("src/app-menu.ts", "utf8");
  assert.match(menu, /text: "Next Tab", accelerator: "Ctrl\+Tab".*cycleTab\("next"\)/);
  assert.match(menu, /text: "Previous Tab", accelerator: "Ctrl\+Shift\+Tab".*cycleTab\("previous"\)/);
}

export function checkAutomaticPrintHeader() {
  const date = new Date(2026, 11, 2, 16, 50, 42);
  const context = { fileName: 'Experiment "B".hlx', date };
  const settings = { ...DEFAULT_PRINT_SETTINGS, headerText: "Protocol\n42", headerFileName: true, headerDate: true, headerTime: true };
  const css = printPageCss(settings, context);
  assert.ok(css.includes(`content: "Protocol 42 · Experiment \\"B\\".hlx · ${date.toLocaleDateString()} · ${date.toLocaleTimeString()}"`));
  assert.ok(!printPageCss(DEFAULT_PRINT_SETTINGS, context).includes("body::before"));
  assert.ok(printPageCss({ ...DEFAULT_PRINT_SETTINGS, headerDate: true }, context).includes(`content: "${date.toLocaleDateString()}"`));
  assert.ok(printPageCss({ ...DEFAULT_PRINT_SETTINGS, headerTime: true }, context).includes(`content: "${date.toLocaleTimeString()}"`));
}

export function checkClipboardOutputOptions() {
  const data: TableData = {
    columns: ["Title", "Assay", "Other"], rows: [["1.234", "10.278", null]],
    decimals: { Assay: 2 }, cellBackgrounds: { "0,1": "yellow" },
  };
  const range = { c0: 1, c1: 2, r0: 0, r1: 0 };
  const defaults = { includeColumnTitles: false, includeRowTitles: false };
  const options = { ...defaults, includeRowTitles: true, missingValue: "<NA>", shownDigits: true, includeBackgroundColors: true };
  assert.equal(toTSV(data, range, ",", options), "1,234\t10,28\t<NA>");
  assert.equal(toHTMLTable(data, range, ",", options),
    '<table><tbody><tr><td>1,234</td><td style="background-color: #fef9c3">10,28</td><td>&lt;NA&gt;</td></tr></tbody></table>');
  assert.equal(toTSV(data, range, ".", defaults), "10.278\t");
  assert.ok(!toHTMLTable(data, range, ".", defaults).includes("background-color"));
  assert.equal(toTSV(data, range, ".", { ...defaults, missingValue: 'NA\t"' }), '10.278\t"NA\t"""');
}
