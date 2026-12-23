// Lane E (plane12) — CodeRabbit UI/misc/a11y cluster pins.
// Standalone: node --import tsx tests/plane12/e.ts
// Behavioral pins fail on base (bbd22e0d) and pass on head; source-text
// pins lock the disclosure/keyboard wording the bot findings named.
import { readFileSync } from "node:fs";
import { readTable } from "../../src/lib/dataset";
import * as dm from "../../src/lib/dataset-manager";
import { plotColumns } from "../../src/views/graphs/index";
import {
  applySummaryFormatNested,
  canTransposeTable,
  checkTableCompatibility,
  integerBlockProblems,
  isIntegralEntry,
  parseTiterCellsFull,
} from "../../src/views/tables/table-data";
import { MULTIPLE_WIZARDS } from "../../src/views/analyses/wizards/multiple";
import { COLUMN_WIZARDS } from "../../src/views/analyses/wizards/column";
import { answersFromParams } from "../../src/views/analyses/wizards/params-to-answers";
import type { TableData } from "../../src/store/types";
import { toggleManualFold, transitionManualFolds } from "../../src/lib/table-folders";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};
const src = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ── Med#60: one-column grouped/nested sets rename with group semantics ──
{
  const grouped: TableData = {
    columns: ["Title", "A:Y1", "B:Y1"],
    groups: 2,
    replicates: 1,
    rows: [["r1", "1", "2"]],
  };
  check(
    "M60 grouped 1-col rename to existing group refused",
    dm.renameDataSetByName(grouped, "column", "A", "B") === null,
  );
  const renamed = dm.renameDataSetByName(grouped, "column", "A", "C");
  check(
    "M60 grouped 1-col rename keeps :Y1 suffix",
    renamed?.data.columns.join("|") === "Title|C:Y1|B:Y1",
    renamed?.data.columns.join("|") ?? "null",
  );
  const nested: TableData = {
    columns: ["Title", "A:S1:R1", "B:S1:R1"],
    groups: 2,
    subgroups: 1,
    replicates: 1,
    rows: [["r1", "1", "2"]],
  };
  const nestedRenamed = dm.renameDataSetByName(nested, "multiple", "A", "C");
  check(
    "M60 nested 1-col rename keeps :S1:R1 suffix",
    nestedRenamed?.data.columns.join("|") === "Title|C:S1:R1|B:S1:R1",
    nestedRenamed?.data.columns.join("|") ?? "null",
  );
}

// ── Low#79: transpose guard checks the resulting height ──
{
  const wide = (dataCols: number): TableData => ({
    columns: ["Title", ...Array.from({ length: dataCols }, (_, i) => `C${i + 1}`)],
    rows: [Array.from({ length: dataCols + 1 }, (_, i) => (i === 0 ? "r1" : "1"))],
  });
  check("L79 256 data columns still transpose", canTransposeTable(wide(256), "column") === true);
  check("L79 257 data columns refused (result would exceed 256 rows)", canTransposeTable(wide(257), "column") === false);
  check("L79 300 data columns refused", canTransposeTable(wide(300), "column") === false);
}

// ── Low#94: malformed background keys refused ──
{
  const bad = JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "0,0,1": "red" } });
  check("L94 background key 0,0,1 refused", parseTiterCellsFull(bad) === null);
  const padded = JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "00,0": "red" } });
  check("L94 background key 00,0 refused", parseTiterCellsFull(padded) === null);
  const good = JSON.stringify({ v: 2, cells: [["10"]], backgrounds: { "0,0": "red" } });
  check("L94 background key 0,0 accepted", parseTiterCellsFull(good)?.marks.backgrounds["0,0"] === "red");
}

// ── Low#236/237/238: integer entry validation ──
{
  check("L237 1e-324 is not integral", isIntegralEntry("1e-324") === false);
  check("L237 1.0000000000000001 is not integral", isIntegralEntry("1.0000000000000001") === false);
  check("L237 1.0 integral (control)", isIntegralEntry("1.0") === true);
  check("L237 1e3 integral (control)", isIntegralEntry("1e3") === true);
  check("L237 1.5 not integral (control)", isIntegralEntry("1.5") === false);
  check("L237 -0.0 integral (control)", isIntegralEntry("-0.0") === true);
  check("L237 100e-2 integral (control)", isIntegralEntry("100e-2") === true);

  const data: TableData = {
    columns: ["Title", "A", "B", "Calc"],
    integerColumns: { A: true, Calc: true },
    calculated: [{ name: "Calc", formula: "A+B" }],
    rows: [["r1", "1", "2", "3"]],
  };
  const blank = integerBlockProblems(data, 0, 1, [[" ", "2", "1.5"]]);
  check("L238 whitespace-only blank allowed in block", blank.length === 0, JSON.stringify(blank));
  const frac = integerBlockProblems(data, 0, 1, [["1.5", "2", "1.5"]]);
  check(
    "L236 calculated column exempt from block validation",
    frac.length === 1 && frac[0]!.column === "A",
    JSON.stringify(frac),
  );
}

// ── Low#239: nested summary suffixes are standard ──
{
  const nested: TableData = {
    columns: ["Title", "A:S1:R1", "A:S2:R1", "B:S1:R1", "B:S2:R1"],
    groups: 2,
    subgroups: 2,
    replicates: 1,
    rows: [["r1", "1", "1", "1", "1"]],
  };
  const summarized = applySummaryFormatNested(nested, "mean-sd-n");
  const findings = checkTableCompatibility(summarized, "multiple");
  check(
    "L239 mean-sd-n nested suffixes not flagged nonstandard",
    !findings.some((f) => f.code === "nonstandard-subcolumn-title"),
    findings.map((f) => f.code).join(","),
  );
  check(
    "L239 generated suffixes are Mean/SD/N",
    summarized.columns.slice(1, 4).join("|") === "A:S1:Mean|A:S1:SD|A:S1:N",
    summarized.columns.join("|"),
  );
}

// ── Med#59 + Low#266: graph this data set / shown-in counting ──
{
  const helper = (dm as Record<string, unknown>).dataSetGraphOptions as
    | ((type: string, tableType: string, data: TableData, setName: string, base: Record<string, unknown>) => Record<string, unknown> | null)
    | undefined;
  check("M59 dataSetGraphOptions helper exists", typeof helper === "function");

  const mv: TableData = {
    columns: ["Title", "X", "Y", "Z"],
    rows: [
      ["r1", "1", "2", "3"],
      ["r2", "4", "5", "6"],
    ],
  };
  if (helper) {
    const scatter = helper("xy-scatter", "multiple", mv, "Z", {});
    const plotted = scatter ? plotColumns(readTable(mv), "xy-scatter", scatter as never, "multiple") : [];
    check("M59 MV scatter of Z actually plots Z", plotted.some((c) => c.name === "Z"), plotted.map((c) => c.name).join(","));
    check("M59 ROC cannot show one set alone (null)", helper("roc-curve", "column", mv, "Z", {}) === null);
    check("M59 volcano cannot show one set alone (null)", helper("volcano", "column", mv, "Z", {}) === null);
    check("M59 bland-altman cannot show one set alone (null)", helper("bland-altman", "column", mv, "Z", {}) === null);
    check("M59 bubble cannot show one set alone (null)", helper("bubble-plot", "multiple", mv, "Z", {}) === null);
    const col = helper("individual", "column", { columns: ["Title", "A", "B"], rows: [["r1", "1", "2"]] }, "A", {});
    check("M59 ordinary graph keeps sets filter", Array.isArray(col?.sets) && (col!.sets as string[]).includes("A"), JSON.stringify(col?.sets));
  }

  const graphNode = (id: string, graphOptions?: Record<string, unknown>) =>
    ({
      id,
      type: "graph",
      name: id,
      parentId: "mv-table",
      graphType: "xy-scatter",
      graphOptions,
    }) as never;
  const nodes: Record<string, never> = {
    "mv-table": { id: "mv-table", type: "table", name: "MV", parentId: null, tableType: "multiple", data: mv } as never,
    g1: graphNode("g1"),
    g2: graphNode("g2", { xVariable: "X", yVariable: "Z" }),
    g3: graphNode("g3", { sets: ["Z"] }),
  };
  const childOrder = { "mv-table": ["g1", "g2", "g3"] };
  check("L266 unfiltered MV scatter counts X", dm.graphsShowingDataSet(nodes, childOrder, "mv-table", "X").includes("g1"));
  check("L266 unfiltered MV scatter does not count Z", !dm.graphsShowingDataSet(nodes, childOrder, "mv-table", "Z").includes("g1"));
  check("L266 MV scatter with yVariable Z counts Z", dm.graphsShowingDataSet(nodes, childOrder, "mv-table", "Z").includes("g2"));
  check("L266 sets-filtered graph counts Z", dm.graphsShowingDataSet(nodes, childOrder, "mv-table", "Z").includes("g3"));
}

// ── Med#64 + Low#276 + Low#246: wizard grouping / restore ──
{
  const cr = MULTIPLE_WIZARDS["competing-risks"]!;
  const twoCol: TableData = {
    columns: ["Title", "Time", "Status"],
    rows: [
      ["r1", "5", "1"],
      ["r2", "3", "0"],
    ],
  };
  const ds = readTable(twoCol);
  const qs = cr.questions({ time: "Time", status: "Status" }, ds, "multiple").filter(Boolean) as { id: string; options?: { value: string }[] }[];
  const groupQ = qs.find((q) => q.id === "groupBy");
  check("M64 competing-risks offers None — all subjects", (groupQ?.options ?? []).some((o) => o.value === "\u0000none"), JSON.stringify(groupQ?.options));
  const finNone = cr.finish({ time: "Time", status: "Status", groupBy: "\u0000none" }, ds, "multiple") as unknown as { params: Record<string, unknown> };
  check("M64 finish omits groupBy for None", !("groupBy" in finNone.params), JSON.stringify(finNone.params));
  const finGrouped = cr.finish({ time: "Time", status: "Status", groupBy: "Arm" }, ds, "multiple") as unknown as { params: Record<string, unknown> };
  check("M64 finish keeps a real grouping", finGrouped.params.groupBy === "Arm");

  const restored = answersFromParams("competing-risks", { time: "Time", status: "Status", groupBy: "Arm" } as never, ds, "multiple");
  check("L276 competing-risks restore returns answers", restored !== null && restored.time === "Time" && restored.status === "Status" && restored.groupBy === "Arm", JSON.stringify(restored));
  const restoredUngrouped = answersFromParams("competing-risks", { time: "Time", status: "Status" } as never, ds, "multiple");
  check("L276 ungrouped restore leaves groupBy unset", restoredUngrouped !== null && !("groupBy" in restoredUngrouped), JSON.stringify(restoredUngrouped));

  const rmDs = readTable({ columns: ["Title", "A", "B"], rows: [["r1", "1", "2"], ["r2", "3", ""]] });
  const rmStored = { sets: ["A", "B"], mixed: true, posthoc: "none" };
  const rm = answersFromParams("rm-anova", rmStored as never, rmDs, "column");
  check("L246 mixed restore without dfMethod keeps kenward-roger", rm?.dfMethod === "kenward-roger", JSON.stringify(rm?.dfMethod));
  const rmFin = COLUMN_WIZARDS["compare-many-groups"]!.finish(rm!, rmDs, "column") as unknown as { params: Record<string, unknown> };
  check("L246 predating mixed analysis round-trips without dfMethod", !("dfMethod" in rmFin.params), JSON.stringify(rmFin.params));
  const rmSat = COLUMN_WIZARDS["compare-many-groups"]!.finish(
    { ...rm!, dfMethod: "satterthwaite" },
    rmDs,
    "column",
  ) as unknown as { params: Record<string, unknown> };
  check("L246 explicit satterthwaite still stored", rmSat.params.dfMethod === "satterthwaite", JSON.stringify(rmSat.params));
}

// ── Low#193: Dunnett control for a factor named with a colon ──
{
  const wiz = MULTIPLE_WIZARDS["multifactor-anova"]!;
  const mf: TableData = {
    columns: ["Title", "Response", "Treatment:Type"],
    rows: [
      ["r1", "1", "Ctrl"],
      ["r2", "2", "Drug"],
      ["r3", "3", "Ctrl"],
      ["r4", "4", "Drug"],
    ],
  };
  const qs = wiz
    .questions({ response: "Response", factors: ["Treatment:Type"], posthoc: "dunnett" }, readTable(mf), "multiple")
    .filter(Boolean) as { id: string; options?: { value: string }[] }[];
  const control = qs.find((q) => q.id === "control");
  check(
    "L193 Dunnett control question offered for colon-named factor",
    control !== undefined && (control.options ?? []).some((o) => o.value === "Ctrl"),
    qs.map((q) => q.id).join(","),
  );
}

// ── Source pins: disclosure text, keyboard handlers, aria ──
{
  const feedback = src("src/components/feedback-consent-dialog.tsx");
  check("M46 consent no longer guarantees no table values", !feedback.includes("no table data values and no file contents"));
  check("M46 consent says AI text may quote read values", /may quote|can include|might include/.test(feedback));
  check("L155 consent names last-published project", feedback.includes("last-published"));

  const crash = src("src/components/crash-report-dialog.tsx");
  check("L154 crash dialog qualifies file-path claim", !crash.includes("No file paths, no file contents, no user data"));
  check("L154 crash dialog mentions relative paths kept", /relative/.test(crash));

  const sendFb = src("src/components/send-feedback-dialog.tsx");
  check("L156 send-feedback disclosure names report type", /report type|kind/.test(sendFb.split("description=")[1]?.slice(0, 300) ?? ""));

  const template = src("src/components/template-dialog.tsx");
  check("L151 template dialog says instructions take precedence on open", /instructions/.test(template) && /precedence|shown first|instead/.test(template));

  const aiConn = src("src/components/ai-connections-dialog.tsx");
  check("L152 ChatGPT consent says replace loopback with public address", /replace the 127\.0\.0\.1[\s\S]{0,120}public address/.test(aiConn));

  const prefs = src("src/components/preferences-dialog.tsx");
  const inspector = src("src/components/inspector.tsx");
  check("L147 prefs autosave-off text no longer claims closing asks", !prefs.includes("closing with unsaved changes asks whether to save first"));
  check("L147 inspector autosave-off text no longer claims closing asks", !inspector.includes("will still ask about unsaved changes when you close"));

  const checklists = src("src/views/analyses/wizards/checklists.ts");
  check("L261 checklist describes one-unit increase, not doubling", !checklists.includes("doubling a predictor") && checklists.includes("by one unit"));

  const aiChat = src("src/components/ai-chat-panel.tsx");
  check("L49 rAF callback rechecks pinnedToBottom", /pinnedToBottom\.current\) return|!pinnedToBottom\.current/.test(aiChat.split("requestAnimationFrame")[1]?.slice(0, 300) ?? ""));
  check("L127 countdown span is aria-hidden", /<span[^>]*aria-hidden="true"[^>]*>\s*No answer in/.test(aiChat));

  const grid = src("src/views/tables/grid.tsx");
  check("L126 Escape clears paste offer only when not defaultPrevented", grid.includes("defaultPrevented") && grid.includes("pasteOffer"));

  const results = src("src/views/analyses/analysis-results-view.tsx");
  check("L139 no raw tab id interpolated into selector", !results.includes('data-result-tab="${id}"'));
  check(
    "L138/L140 cycling shortcuts work from Hide/Tabs siblings",
    (results.split("data-hide-tab")[1]?.slice(0, 600) ?? "").includes("onTabCycleKeyDown") &&
      (results.split("data-tabs-menu")[1]?.slice(0, 600) ?? "").includes("onTabCycleKeyDown") &&
      results.includes("onKeyDown={onTabStripKeyDown}"),
  );

  const sidebar = src("src/components/project-sidebar.tsx");
  check("L132 collapsing a parent resolves active descendant", /if \(!open\)[\s\S]{0,600}setActiveNode\(/.test(sidebar.split("const setOpen")[1]?.slice(0, 1200) ?? ""));
  check("L133 context menu searches table/sample children", (sidebar.split("onContextMenu")[1]?.slice(0, 900) ?? "").includes("children"));
  check("L270 thumbnail refs include info sheets", /info/.test(sidebar.split("const refs = [")[1]?.slice(0, 400) ?? ""));
  // Sweep 161/162: manual folds are per-folder records; they clear
  // on active-sheet change, on the sheet moving out of / into a
  // folder (or its folder being deleted), and when the folder is
  // opened again or deleted. Folder row/triangle focus the tree.
  // Sweep 163: behavioural, via the pure helper the sidebar wires.
  check("sweep163 sidebar wires fold helper", sidebar.includes("useRef<Map<string, string | null>>(new Map())") && sidebar.includes("transitionManualFolds(") && sidebar.includes("toggleManualFold("));
  {
    const folded = (id: string) => ({ id, collapsed: true });
    let manual = toggleManualFold(new Map(), { id: "f1", collapsed: false }, "s1");
    manual = toggleManualFold(manual, { id: "f2", collapsed: false }, "s1");
    check("sweep163 manual folds are per-folder", manual.size === 2 && manual.get("f1") === "s1" && manual.get("f2") === "s1");
    const base = { manual, prevActiveFolder: { activeNodeId: "s1", folderId: "f1" } };
    const stands = transitionManualFolds(base, { activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: true, folders: [folded("f1"), folded("f2")] });
    check("sweep163 manual fold suppresses auto-unfold for its folder", stands.autoUnfoldFolderId === null && stands.state.manual.size === 2);
    const switched = transitionManualFolds(base, { activeNodeId: "s2", activeFolderId: "f1", activeFolderCollapsed: true, folders: [folded("f1"), folded("f2")] });
    check("sweep163 manual fold clears on active sheet change", switched.autoUnfoldFolderId === "f1" && switched.state.manual.size === 0);
    const moved = transitionManualFolds(base, { activeNodeId: "s1", activeFolderId: "f2", activeFolderCollapsed: true, folders: [folded("f1"), folded("f2")] });
    check("sweep163 manual fold clears on move-out/into", moved.autoUnfoldFolderId === "f2" && moved.state.manual.size === 0);
    const opened = transitionManualFolds(base, { activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: false, folders: [{ id: "f1", collapsed: false }, folded("f2")] });
    check("sweep163 manual fold clears when folder opened/deleted", opened.state.manual.size === 1 && opened.state.manual.has("f2"));
    const refolded = transitionManualFolds(opened.state, { activeNodeId: "s1", activeFolderId: "f1", activeFolderCollapsed: true, folders: [folded("f1"), folded("f2")] });
    check("sweep163 external refold auto-unfolds", refolded.autoUnfoldFolderId === "f1");
  }
  check("sweep161 folder row/triangle focus via selectFolder", sidebar.split("selectFolder(folder.id);").length - 1 === 2);

  const picker = src("src/components/remote-picker.tsx");
  check("L153 remote picker does not offer binary .pzf", !/endsWith\("\.pzf"\)/.test(picker));
}

console.log(`\nplane12/e: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
