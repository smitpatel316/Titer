/// <reference types="node" />
// Seq 964 remainder: the store-action vs dispatch vs tool recount,
// scripted so it cannot go stale silently (the Dec 21 hand count was
// 84 dispatch cases at 120 tools; at this lane's open it was 95 cases
// at 123 tools — both numbers moved under the audit).
//
// Three inventories, all read from source:
//  1. Registered `titer_*` tools (Rust router) + allowlist groups.
//  2. Frontend dispatch cases (`executeJob` switch) and their
//     operation classification — every case in exactly one of
//     MCP_ACTION_OPERATIONS / MCP_READONLY_ACTIONS /
//     MCP_APP_LEVEL_ACTIONS.
//  3. Store actions (`ProjectActions`) — every action classified
//     below as covered (the tool/dispatch that reaches it), internal
//     (UI/session plumbing with no agent meaning), or a named gap.
// A new tool, case or action fails here until it is classified —
// that failure is the recount doing its job.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { readRustMcpSource } from "../rust-source";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");

// ── 1. Tools + allowlist ─────────────────────────────────────────────
const mcp = readRustMcpSource(REPO);
const tools = [...mcp.matchAll(/name = "(titer_[a-z0-9_]+)"/g)].map((m) => m[1]);
const uniqueTools = [...new Set(tools)];
check("130 tools registered, no duplicates", tools.length === 130 && uniqueTools.length === 130, `${tools.length} names, ${uniqueTools.length} unique`);
const readOnly = (mcp.match(/read_only_hint = true/g) ?? []).length;
const mutating = (mcp.match(/read_only_hint = false/g) ?? []).length;
check("36 read-only / 94 mutating", readOnly === 36 && mutating === 94, `${readOnly}/${mutating}`);

const settings = read("src-tauri/src/mcp/settings.rs");
const groupBlocks = [...settings.matchAll(/id: "([a-z_]+)",[\s\S]*?tools: &\[([\s\S]*?)\],\n    \}/g)];
const grouped = groupBlocks.flatMap(([, , list]) => [...list.matchAll(/"(titer_[a-z0-9_]+)"/g)].map((m) => m[1]));
check("14 allowlist groups cover every tool exactly once",
  groupBlocks.length === 14 && grouped.length === 130 && new Set(grouped).size === 130 &&
  [...grouped].sort().join() === [...uniqueTools].sort().join(),
  `${groupBlocks.length} groups, ${grouped.length} grouped`);
const defaultGroups = [...settings.match(/ALLOWLIST_DEFAULT_GROUPS: &\[&str\] = &\[([\s\S]*?)\];/)![1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
const defaultCount = groupBlocks
  .filter(([, id]) => defaultGroups.includes(id))
  .reduce((sum, [, , list]) => sum + [...list.matchAll(/"titer_/g)].length, 0);
check("93 default-on tools (opt-in: destructive/export/cloud/project/feedback/flow)",
  defaultCount === 93 && ["destructive", "export", "cloud", "project", "feedback", "flow"].every((g) => !defaultGroups.includes(g)),
  `${defaultCount} default-on, groups ${defaultGroups.join(",")}`);

// ── 2. Dispatch cases + classification ───────────────────────────────
const dispatch = read("src/store/mcp-dispatch.ts");
const cases = [...dispatch.matchAll(/case "([a-z0-9-]+)":/g)].map((m) => m[1]);
check("100 dispatch cases, no duplicates", cases.length === 100 && new Set(cases).size === 100, `${cases.length} cases`);
const classified = (pattern: RegExp) => [...dispatch.match(pattern)![1].matchAll(/"([a-z0-9-]+)"/g)].map((m) => m[1]);
const operations = [...dispatch.match(/MCP_ACTION_OPERATIONS[^=]*= \{([\s\S]*?)\n\};/)![1].matchAll(/^  "([a-z0-9-]+)":/gm)].map((m) => m[1]);
const readonly = classified(/MCP_READONLY_ACTIONS[^=]*= \[([\s\S]*?)\];/);
const appLevel = classified(/MCP_APP_LEVEL_ACTIONS[^=]*= \[([\s\S]*?)\];/);
const allClassified = [...operations, ...readonly, ...appLevel];
check("every dispatch case classified exactly once (operations/readonly/app-level)",
  allClassified.length === cases.length && [...allClassified].sort().join() === [...cases].sort().join(),
  `${operations.length} operations, ${readonly.length} readonly, ${appLevel.length} app-level; unclassified: ${cases.filter((c) => !allClassified.includes(c)).join(",") || "none"}`);
// Tools with no dispatch case are Rust-native (snapshot readers, cloud,
// feedback, backups, AI-provider listing, feedback sharing, project
// create/open, jobs) — named here so a tool that silently loses its
// dispatch case fails instead of reading as native.
const RUST_NATIVE_TOOLS = [
  "titer_list_projects", "titer_list_tables", "titer_read_table_summary", "titer_read_results",
  "titer_read_graph", "titer_list_backups", "titer_read_figure", "titer_read_info_sheet",
  "titer_read_activity", "titer_read_error_log", "titer_send_feedback", "titer_project_summary",
  "titer_search", "titer_get_analysis_params", "titer_create_project", "titer_open_project",
  "titer_read_floating_notes", "titer_read_job", "titer_list_jobs", "titer_cancel_job",
  "titer_cloud_status", "titer_cloud_list", "titer_cloud_metadata", "titer_cloud_revisions",
  "titer_cloud_download", "titer_cloud_upload", "titer_cloud_upload_new", "titer_cloud_create_folder",
  "titer_cloud_move", "titer_list_ai_providers", "titer_set_feedback_sharing",
];
check("31 Rust-native tools; the other 99 dispatch to the frontend (100 cases incl. noop)",
  RUST_NATIVE_TOOLS.length === 31 && RUST_NATIVE_TOOLS.every((t) => uniqueTools.includes(t)) &&
  uniqueTools.length - RUST_NATIVE_TOOLS.length === cases.length - 1,
  `${uniqueTools.length - RUST_NATIVE_TOOLS.length} dispatched vs ${cases.length} cases`);

// ── 3. Store actions ─────────────────────────────────────────────────
// covered: <tool or dispatch that reaches it> · internal: <why no
// agent surface> · gap: <named remainder>. Backup restore is not a
// store action (it is the crash-recovery dialog in use-document.ts):
// deliberately user-only, titer_list_backups points the agent at it.
const STORE_ACTIONS: Record<string, string> = {
  get: "internal: state read for the UI/dispatch, snapshots serve agents",
  createTable: "covered: titer_create_table",
  createSimulatedTable: "covered: titer_simulate_data",
  createTableWithData: "covered: titer_write_table / import tools",
  createTransformed: "covered: composed — create_table + write_table of transformed values (wizard convenience)",
  createAnalysis: "covered: titer_run_analysis",
  createFlowSample: "covered: titer_import_fcs",
  updateFlowSampleCompensation: "covered: titer_apply_flow_compensation",
  updateFlowSampleTransforms: "covered: titer_transform_flow_parameter",
  updateFlowSampleGating: "covered: titer_create_flow_gate / titer_apply_flow_gates",
  createFlowStatsTable: "covered: titer_flow_population_stats",
  createPluginAnalysis: "covered: titer_run_plugin_analysis",
  createGraph: "covered: titer_build_graph",
  setGraphSources: "covered: titer_update_graph source_table_ids",
  applyWand: "covered: titer_apply_wand",
  batchRunAnalysis: "covered: titer_batch_run_analysis",
  runWorkflow: "covered: titer_run_workflow",
  cloneGraph: "covered: titer_clone_graph",
  duplicateGalleryGraphs: "covered: titer_duplicate_gallery_graphs",
  mergeProject: "covered: titer_merge_project",
  createFigure: "covered: titer_create_figure",
  createInfoSheet: "covered: titer_create_info_sheet",
  updateInfoSheet: "covered: titer_update_info_sheet",
  updateFigure: "covered: titer_update_figure",
  applyScript: "covered: titer_run_script (destructive group)",
  setActiveNode: "covered: titer_activate_node",
  renameNode: "covered: titer_rename_node",
  duplicateNode: "covered: composed — clone_graph/clone_analysis/clone_figure/duplicate_table_family by node kind",
  removeNode: "covered: titer_delete_node (destructive group)",
  cacheAnalysisResult: "internal: session result cache, titer_read_results reads it",
  clearCachedAnalysisResult: "internal: session result cache invalidation",
  setAnalysisFrozen: "covered: titer_freeze_analysis",
  setTableFrozen: "covered: titer_freeze_table",
  setAnalysisParams: "covered: titer_rerun_analysis params",
  repointAnalysis: "covered: titer_repoint_analysis",
  changeGraphType: "covered: titer_update_graph graph_type",
  duplicateFamily: "covered: titer_duplicate_table_family",
  createTableWithGraph: "covered: composed — titer_create_table + titer_build_graph",
  setGraphFrozen: "covered: titer_freeze_graph / titer_freeze_figure",
  setResultCellBackground: "covered: titer_set_result_cell_background",
  addDrawingObject: "covered: titer_add_drawing_object",
  updateDrawingObject: "covered: titer_update_drawing_object",
  deleteDrawingObject: "covered: titer_delete_drawing_object",
  arrangeDrawingObjects: "covered: titer_arrange_drawing_objects",
  addDrawingObjects: "covered: composed — titer_add_drawing_object per object",
  setDrawingGuides: "internal: canvas view state (guides), not project data",
  setDrawingSnap: "internal: canvas view state (snap), not project data",
  updateTable: "covered: titer_write_table / titer_edit_table",
  updateTableInTab: "internal: tab-scoped variant of updateTable for the UI",
  createTableWithDataInTab: "internal: tab-scoped variant for the UI",
  removeDataSet: "covered: titer_edit_table remove-data-set op",
  convertTableToNested: "covered: titer_convert_to_nested",
  convertNestedImportToNested: "covered: titer_convert_nested_import",
  updateGraph: "covered: titer_update_graph",
  stylePoints: "covered: titer_update_graph options",
  setNotes: "covered: titer_update_sheet_metadata note",
  setTags: "covered: titer_update_sheet_metadata tags",
  setScripts: "gap: saved-script CRUD + run-on-open hooks — destructive-adjacent persistence, needs its own design in the destructive group; titer_run_script covers running one",
  saveLayout: "covered: titer_save_layout",
  applyLayout: "covered: titer_apply_layout",
  renameLayout: "covered: titer_rename_layout",
  updateLayout: "covered: titer_update_layout",
  deleteLayout: "covered: titer_delete_layout",
  createFolder: "covered: titer_create_table_folder",
  renameFolder: "covered: titer_update_table_folder",
  setFolderColor: "covered: titer_update_table_folder",
  setFolderCollapsed: "covered: titer_update_table_folder",
  deleteFolder: "covered: titer_delete_table_folder",
  setTableFolder: "covered: titer_set_table_folder",
  updateGraphs: "covered: titer_unify_graphs / titer_regenerate_graphs",
  unifyGraphs: "covered: titer_unify_graphs",
  updateFloatingNotes: "covered: titer_add/update/delete_floating_note",
  setSheetHighlight: "covered: titer_update_sheet_metadata highlight",
  openSelector: "internal: dialog routing, agents call tools directly",
  closeSelector: "internal: dialog routing",
  setOpenError: "internal: window open-failure state",
  reorderTables: "covered: titer_reorder_nodes",
  reorderChildren: "covered: titer_reorder_nodes",
  undo: "covered: titer_undo",
  redo: "covered: titer_redo",
  loadProject: "covered: titer_open_project / titer_import_prism",
  markProjectSaved: "internal: save bookkeeping, titer_save_project drives it",
  relocateProject: "covered: titer_save_project with path (save-as)",
  getTabState: "internal: per-tab state read for the UI",
  getTabEntries: "covered: titer_list_tabs",
  openTab: "covered: titer_open_tab",
  closeTab: "covered: titer_close_tab",
  activateTab: "covered: titer_activate_tab",
  moveTab: "covered: titer_move_tab",
  loadProjectIntoTab: "internal: tab-scoped load for the UI",
  markTabSaved: "internal: per-tab save bookkeeping",
};

const store = read("src/store/use-project-store.tsx");
const start = store.indexOf("interface ProjectActions {");
let depth = 0;
let end = start;
for (; end < store.length; end++) {
  if (store[end] === "{") depth++;
  else if (store[end] === "}" && --depth === 0) break;
}
// Property declarations AND method signatures (CodeRabbit #517):
// `newAction(): void;` must enter the inventory and fail until
// classified, exactly like `newAction: () => void;`.
const actions = [
  ...store.slice(start, end).matchAll(/^  ([A-Za-z][A-Za-z0-9]*)(?::|\()/gm),
].map((m) => m[1]);
check("91 store actions, every one classified",
  actions.length === 91 &&
  actions.every((a) => a in STORE_ACTIONS) &&
  Object.keys(STORE_ACTIONS).every((a) => actions.includes(a)),
  `${actions.length} actions; unclassified: ${actions.filter((a) => !(a in STORE_ACTIONS)).join(",") || "none"}`);
const gaps = Object.entries(STORE_ACTIONS).filter(([, v]) => v.startsWith("gap:")).map(([k]) => k);
check("named store-action gaps are exactly the recorded remainder",
  gaps.join() === "setScripts", gaps.join(",") || "none");
console.log(
  `recount: ${uniqueTools.length} tools (${readOnly} read-only/${mutating} mutating, ${defaultCount} default-on), ` +
  `${cases.length} dispatch cases + ${RUST_NATIVE_TOOLS.length} Rust-native, ${actions.length} store actions ` +
  `(${Object.values(STORE_ACTIONS).filter((v) => v.startsWith("covered")).length} covered, ` +
  `${Object.values(STORE_ACTIONS).filter((v) => v.startsWith("internal")).length} internal, ${gaps.length} gap)`,
);

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
