/// <reference types="node" />
// Seq 964: table-folder MCP executors (list/create/update/delete/assign)
// over a fake store — validation, uniqueness, delete-keeps-tables.
import {
  executeCreateTableFolder,
  executeDeleteTableFolder,
  executeListTableFolders,
  executeSetTableFolder,
  executeUpdateTableFolder,
  type FolderJobDeps,
} from "../../src/store/mcp-folders";
import type { ProjectNode, TableFolder } from "../../src/store/types";

let failures = 0;
let checks = 0;
function check(name: string, ok: boolean, detail = "") {
  checks++;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failures++;
}

const nodes: Record<string, ProjectNode> = {
  t1: { id: "t1", type: "table", name: "One", parentId: null, folderId: "f1" } as ProjectNode,
  t2: { id: "t2", type: "table", name: "Two", parentId: null } as ProjectNode,
};
let folders: TableFolder[] = [{ id: "f1", name: "Assays", color: "green" }];
const deps: FolderJobDeps = {
  getState: () => ({ nodes, tableFolders: folders }),
  createFolder: (name, color, tableId) => {
    const id = `f${folders.length + 1}`;
    folders = [...folders, { id, name, color }];
    if (tableId) nodes[tableId] = { ...nodes[tableId], folderId: id };
    return id;
  },
  renameFolder: (id, name) => { folders = folders.map((f) => (f.id === id ? { ...f, name } : f)); },
  setFolderColor: (id, color) => { folders = folders.map((f) => (f.id === id ? { ...f, color } : f)); },
  setFolderCollapsed: (id, collapsed) => {
    folders = folders.map((f) => (f.id === id ? { ...f, collapsed } : f));
  },
  deleteFolder: (id) => {
    folders = folders.filter((f) => f.id !== id);
    for (const n of Object.values(nodes)) if (n.folderId === id) delete n.folderId;
  },
  setTableFolder: (tableId, folderId) => {
    const next = { ...nodes[tableId] };
    if (folderId) next.folderId = folderId; else delete next.folderId;
    nodes[tableId] = next;
  },
};
const job = (action: string, args: Record<string, unknown>) =>
  ({ job_id: "j1", action, project_id: "project-1", args }) as never;

const listed = executeListTableFolders(job("list-table-folders", {}), deps).result as any;
check("list folders + ungrouped", listed.folders[0].table_ids.join() === "t1" && listed.ungrouped_table_ids.join() === "t2");

const created = executeCreateTableFolder(job("create-table-folder", { name: "Controls", color: "red", table_id: "t2" }), deps);
check("create with table", (created.result as any).folder_id === "f2" && nodes.t2.folderId === "f2");

let threw = "";
try { executeCreateTableFolder(job("create-table-folder", { name: "X", color: "pink" }), deps); } catch (e) { threw = String(e); }
check("bad colour refused", threw.includes("color"), threw);

threw = "";
try { executeUpdateTableFolder(job("update-table-folder", { folder_id: "f2", name: "Assays" }), deps); } catch (e) { threw = String(e); }
check("duplicate rename refused", threw.includes("already exists"), threw);

const updated = executeUpdateTableFolder(job("update-table-folder", { folder_id: "f2", name: "Controls 2", collapsed: true }), deps);
check("update name+collapsed", (updated.result as any).changed.join() === "name,collapsed" && folders[1].collapsed === true);

const moved = executeSetTableFolder(job("set-table-folder", { table_id: "t1" }), deps);
check("ungroup table", (moved.result as any).folder_id === null && !nodes.t1.folderId);

const deleted = executeDeleteTableFolder(job("delete-table-folder", { folder_id: "f2" }), deps);
check("delete keeps tables", (deleted.result as any).tables_kept_ungrouped.join() === "t2" && !nodes.t2.folderId && folders.length === 1);

threw = "";
try { executeDeleteTableFolder(job("delete-table-folder", { folder_id: "nope" }), deps); } catch (e) { threw = String(e); }
check("unknown folder named", threw.includes("titer_list_table_folders"), threw);

// Sweep 159: a failed update applies nothing (validate-first).
threw = "";
try { executeUpdateTableFolder(job("update-table-folder", { folder_id: "f1", name: "Renamed", color: "pink" }), deps); } catch (e) { threw = String(e); }
check("failed update leaves name unchanged (sweep159)", threw.includes("color") && folders[0].name === "Assays", threw);

// Sweep 159: create reports the uniquified name the store assigns.
const dup = executeCreateTableFolder(job("create-table-folder", { name: "Assays" }), deps);
check("create duplicate reports uniquified name (sweep159)", (dup.result as any).name === "Assays (2)", JSON.stringify(dup.result));

// Sweep 159: a table naming a missing folder lists as ungrouped.
nodes.t3 = { id: "t3", type: "table", name: "Three", parentId: null, folderId: "gone" } as ProjectNode;
const relisted = executeListTableFolders(job("list-table-folders", {}), deps).result as any;
check("dangling folderId lists ungrouped (sweep159)", relisted.ungrouped_table_ids.includes("t3"), JSON.stringify(relisted.ungrouped_table_ids));

console.log(`\n${checks - failures}/${checks} checks passed.`);
process.exit(failures ? 1 : 0);
