import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DEFAULT_PRINT_SETTINGS, printPageCss } from "../src/lib/print-settings";
import { parseProjectText, serializeProjectFile } from "../src/lib/project-file";
import { executeActivateTab, executeOpenTab, type TabsJobDeps } from "../src/store/mcp-tabs";
import { type TableData } from "../src/store/types";
import { newGraphOptions } from "../src/views/graphs";
import { duplicateProjectTab, makeInitialTabsState, tabInfos, tabsReducer } from "../src/store/use-project-store";
import { toHTMLTable, toTSV } from "../src/views/tables/table-data";

/** One table + one analysis + one graph linked to it, as a loaded tab. */
function experimentTabs() {
  let tabs = makeInitialTabsState();
  const originalId = tabs.activeId;
  tabs = tabsReducer(tabs, {
    type: "load", filePath: "/projects/Experiment.hlx", activeNodeId: "analysis", rootOrder: ["table"],
    childOrder: { table: ["analysis", "graph"] },
    nodes: {
      table: { id: "table", type: "table", name: "Experiment", parentId: null, tableType: "column",
        data: { columns: ["Title", "A"], rows: [[null, "10"]] } },
      analysis: { id: "analysis", type: "analysis", name: "Compare", parentId: "table", analysisType: "compare-two-groups" },
      graph: { id: "graph", type: "graph", name: "Show", parentId: "table", graphType: "individual",
        // newGraphOptions (not the bare defaults): a real graph carries its
        // palette, so the written file re-opens unedited — the reader fills
        // in a missing palette and marks the file updated.
        graphOptions: { ...newGraphOptions("individual"), sigAnalysisId: "analysis", sigAnalysisIds: ["analysis"] } },
    },
  });
  return { tabs, originalId };
}

export async function checkProjectTabDuplicate() {
  const { tabs: initialTabs, originalId } = experimentTabs();
  let tabs = initialTabs;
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
  assert.match(readFileSync("src/app-menu.ts", "utf8"), /text: "Duplicate",[\s\S]{0,200}?duplicateProject\(\)/);
}

/** B9 File ▸ Duplicate (Prism Mac): the copy is a real file on disk,
 *  opened in a new tab — both tabs open, the original untouched, the copy
 *  independent. The native picker and write are the GUI's; this pins the
 *  state flow the dialog brackets: duplicate → serialize → parse the
 *  written bytes back → load into the new tab at its path. Pre-fix FAIL:
 *  the old menu cloned in memory only, so no file ever existed to parse
 *  and no tab carried the copy's path. */
export async function checkFileDuplicateToDisk() {
  const { tabs: initialTabs, originalId } = experimentTabs();
  let tabs = initialTabs;
  const original = tabs.tabs[originalId];
  assert.equal(original.filePath, "/projects/Experiment.hlx");
  assert.equal(original.isDirty, false);
  const originalData = JSON.stringify(original.nodes.table.data);

  // The copy is what gets written: serialize it, parse the bytes back
  // (the file on disk must be a valid project), and load the parsed
  // project into the new tab at its path.
  const copyId = "copy";
  const copy = duplicateProjectTab(original, copyId);
  const text = serializeProjectFile(copy);
  const parsed = parseProjectText(text);
  assert.ok(!("error" in parsed), `duplicate file must parse: ${"error" in parsed ? parsed.error : ""}`);
  assert.equal(parsed.updated, false, "a just-written duplicate must open unedited");
  assert.equal(parsed.project.projectName, "Experiment copy");
  tabs = tabsReducer(tabs, { type: "openTab", id: copyId });
  tabs = tabsReducer(tabs, {
    type: "applyToTab",
    tabId: copyId,
    action: { type: "load", ...parsed.project, filePath: "/projects/Experiment copy.hlx", edited: false },
  });
  const copyTab = tabs.tabs[copyId];
  assert.equal(copyTab.filePath, "/projects/Experiment copy.hlx");
  assert.equal(copyTab.isDirty, false);
  assert.equal(copyTab.projectName, "Experiment copy");
  assert.deepEqual(copyTab.nodes.table.data, original.nodes.table.data);
  assert.notEqual(copyTab.nodes.table.data, original.nodes.table.data);
  // The file carries the remapped analysis ids, and the graph links
  // re-point at them — the copy never reads the original's cached results.
  const copyAnalysisId = copyTab.activeNodeId;
  assert.ok(copyAnalysisId && copyAnalysisId !== "analysis");
  assert.equal(copyTab.nodes[copyAnalysisId].type, "analysis");
  assert.deepEqual(copyTab.childOrder.table, [copyAnalysisId, "graph"]);
  assert.equal(copyTab.nodes.graph.graphOptions?.sigAnalysisId, copyAnalysisId);
  assert.deepEqual(copyTab.nodes.graph.graphOptions?.sigAnalysisIds, [copyAnalysisId]);
  assert.equal(original.nodes.graph.graphOptions?.sigAnalysisId, "analysis");
  // The original tab is untouched: same state, same path, still clean.
  assert.equal(tabs.tabs[originalId], original);
  assert.equal(original.filePath, "/projects/Experiment.hlx");
  assert.equal(original.isDirty, false);
  // Independence: editing the copy's table leaves the original alone.
  tabs = tabsReducer(tabs, {
    type: "applyToTab",
    tabId: copyId,
    action: { type: "updateTable", id: "table", data: { columns: ["Title", "A"], rows: [[null, "99"]] }, label: "Edit copy" },
  });
  assert.equal(tabs.tabs[copyId].nodes.table.data?.rows[0]?.[1], "99");
  assert.equal(JSON.stringify(tabs.tabs[originalId].nodes.table.data), originalData);
  assert.equal(tabs.tabs[originalId], original);
  // Menu wiring (Prism Mac): Duplicate runs the disk-copy flow with
  // Shift-Command-S; Save As moves to Option-Shift-Command-S on the Mac.
  const menu = readFileSync("src/app-menu.ts", "utf8");
  assert.match(menu, /text: "Duplicate",[\s\S]{0,200}?duplicateProject\(\)/);
  assert.match(menu, /text: "Save As…", accelerator: isMac \? "CmdOrCtrl\+Alt\+Shift\+S" : "CmdOrCtrl\+Shift\+S"/);
  assert.match(menu, /\.\.\.\(isMac \? \{ accelerator: "CmdOrCtrl\+Shift\+S" \} : \{\}\)/);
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
