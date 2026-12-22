/// <reference types="node" />
// Seq 964 audit remainder: sheet-metadata + activate-node + move-tab MCP
// executors over a fake store — validate-first, clearing, ordering.
import {
  executeActivateNode,
  executeUpdateSheetMetadata,
  type SheetMetaJobDeps,
} from "../../src/store/mcp-sheet-meta";
import { executeMoveTab, type TabsJobDeps } from "../../src/store/mcp-tabs";
import type { ProjectNode, TagColor } from "../../src/store/types";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const nodes: Record<string, ProjectNode> = {
  t1: { id: "t1", type: "table", name: "One", parentId: null } as ProjectNode,
  g1: { id: "g1", type: "graph", name: "Graph", parentId: "t1" } as ProjectNode,
};
let active: string | null = "t1";
const deps: SheetMetaJobDeps = {
  getState: () => ({ nodes, activeNodeId: active }),
  setNotes: (id, notes) => { nodes[id] = { ...nodes[id], notes: notes || undefined }; },
  setTags: (id, tags: TagColor[]) => { nodes[id] = { ...nodes[id], tags: tags.length ? tags : undefined }; },
  setSheetHighlight: (id, highlight) => {
    const next = { ...nodes[id] };
    if (highlight) next.highlight = highlight; else delete next.highlight;
    nodes[id] = next;
  },
  setActiveNode: (id) => { active = id; },
};
const job = (action: string, args: Record<string, unknown>) =>
  ({ job_id: "j1", action, project_id: "project-1", args }) as never;

const updated = executeUpdateSheetMetadata(
  job("update-sheet-metadata", { node_id: "t1", note: "assay 3", tags: ["blue", "red", "red"], highlight: "green" }),
  deps,
);
check("note+tags+highlight applied, tags ordered/deduped",
  ((updated.result as Record<string, unknown>).changed as string[]).join() === "note,tags,highlight" &&
  nodes.t1.notes === "assay 3" && nodes.t1.tags?.join() === "red,blue" && nodes.t1.highlight === "green",
  JSON.stringify(updated.result));

let threw = "";
try {
  executeUpdateSheetMetadata(job("update-sheet-metadata", { node_id: "t1", note: "changed", tags: ["pink"] }), deps);
} catch (e) { threw = String(e); }
check("bad tag refused, note untouched (validate-first)", threw.includes("pink") && nodes.t1.notes === "assay 3", threw);

const cleared = executeUpdateSheetMetadata(
  job("update-sheet-metadata", { node_id: "t1", note: null, tags: [], highlight: null }),
  deps,
);
check("null/empty clears", !nodes.t1.notes && !nodes.t1.tags && !nodes.t1.highlight &&
  (cleared.result as Record<string, unknown>).note === "" && (cleared.result as Record<string, unknown>).highlight === null);

threw = "";
try { executeUpdateSheetMetadata(job("update-sheet-metadata", { node_id: "t1" }), deps); } catch (e) { threw = String(e); }
check("nothing-to-update refused", threw.includes("nothing to update"), threw);

threw = "";
try { executeActivateNode(job("activate-node", { node_id: "nope" }), deps); } catch (e) { threw = String(e); }
check("unknown sheet named", threw.includes("titer_list_tables"), threw);

const activated = executeActivateNode(job("activate-node", { node_id: "g1" }), deps);
check("activate node", active === "g1" && (activated.result as Record<string, unknown>).previous_node_id === "t1");

// move-tab over a fake tab bar (reducer clamps, as project-tabs does).
const order = ["a", "b", "c"];
const tabDeps: TabsJobDeps = {
  getTabEntries: () => order.map((id) => ({ id, title: id.toUpperCase(), filePath: null, isDirty: false, active: id === "a" })) as never,
  moveTab: (tabId, toIndex) => {
    const from = order.indexOf(tabId);
    const to = Math.max(0, Math.min(toIndex, order.length - 1));
    order.splice(from, 1);
    order.splice(to, 0, tabId);
  },
};
const moved = await executeMoveTab(job("move-tab", { tab_id: "a", to_index: 99 }), tabDeps);
check("move tab clamps to bar end", order.join() === "b,c,a" &&
  (moved.result as Record<string, unknown>).from_index === 0 && (moved.result as Record<string, unknown>).to_index === 2,
  JSON.stringify(moved.result));

threw = "";
try { await executeMoveTab(job("move-tab", { tab_id: "a", to_index: 1.5 }), tabDeps); } catch (e) { threw = String(e); }
check("fractional index refused", threw.includes("to_index"), threw);

// Sweep 160 pins. State here: t1 cleared above.
executeUpdateSheetMetadata(
  job("update-sheet-metadata", { node_id: "t1", note: "keep", tags: ["red"], highlight: "green" }),
  deps,
);

threw = "";
try {
  executeUpdateSheetMetadata(job("update-sheet-metadata", { node_id: "t1", tags: ["toString"] }), deps);
} catch (e) { threw = String(e); }
check(
  "prototype tag colour refused, existing tags untouched (sweep160)",
  threw.includes("toString") && nodes.t1.tags?.join() === "red" && nodes.t1.notes === "keep",
  threw,
);

threw = "";
try {
  executeUpdateSheetMetadata(
    job("update-sheet-metadata", { node_id: "t1", note: "changed", tags: ["blue"] }),
    { ...deps, setTags: undefined },
  );
} catch (e) { threw = String(e); }
check(
  "missing setTags leaves the note unapplied (sweep160)",
  threw.includes("set sheet tags") && nodes.t1.notes === "keep" && nodes.t1.tags?.join() === "red",
  threw,
);

const sameValue = executeUpdateSheetMetadata(
  job("update-sheet-metadata", { node_id: "t1", note: "keep", tags: ["red", "red"], highlight: "green" }),
  deps,
);
check(
  "same-value update reports no changes (sweep160)",
  ((sameValue.result as Record<string, unknown>).changed as string[]).length === 0,
  JSON.stringify(sameValue.result),
);

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
