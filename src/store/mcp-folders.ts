// Table-folder jobs for the MCP dispatcher (seq 964, MCP parity):
// titer_list_table_folders / create / update / delete /
// titer_set_table_folder, on the seq 954 store actions — the same code
// the sidebar runs. Deleting a folder keeps its tables (they return to
// ungrouped); the tool still carries the destructive hint, like the
// other delete tools, because the folder itself is deleted.
import { uniqueFolderName } from "../lib/table-folders";
import type { McpJob } from "../native";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import { SHEET_HIGHLIGHTS, type ProjectNode, type SheetHighlight, type TableFolder } from "./types";

export interface FolderJobState {
  nodes: Record<string, ProjectNode>;
  tableFolders?: TableFolder[];
}

export interface FolderJobDeps {
  getState: () => FolderJobState;
  createFolder?: (name: string, color: SheetHighlight, tableId?: string) => string;
  renameFolder?: (folderId: string, name: string) => void;
  setFolderColor?: (folderId: string, color: SheetHighlight) => void;
  setFolderCollapsed?: (folderId: string, collapsed: boolean, transient?: boolean) => void;
  deleteFolder?: (folderId: string) => void;
  setTableFolder?: (tableId: string, folderId: string | null) => void;
}

export interface FolderJobOutcome {
  result: Record<string, unknown>;
  created?: Record<string, unknown>;
}

function reqStr(job: McpJob, args: Record<string, unknown>, name: string): string {
  const v = args[name];
  if (typeof v !== "string" || v === "") throw jobErr(job, `“${name}” must be a non-empty string.`);
  return v;
}

function optColor(job: McpJob, args: Record<string, unknown>): SheetHighlight | undefined {
  const v = args.color;
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" || !(SHEET_HIGHLIGHTS as readonly string[]).includes(v))
    throw jobErr(job, `“color” must be one of ${SHEET_HIGHLIGHTS.join(", ")}.`);
  return v as SheetHighlight;
}

function reqFolder(job: McpJob, state: FolderJobState, folderId: string): TableFolder {
  const folder = (state.tableFolders ?? []).find((f) => f.id === folderId);
  if (!folder)
    throw jobErr(job, `no table folder with id “${folderId}” — run titer_list_table_folders to see the folders.`);
  return folder;
}

function folderView(state: FolderJobState, f: TableFolder) {
  return {
    id: f.id,
    name: f.name,
    color: f.color,
    collapsed: f.collapsed === true,
    table_ids: Object.values(state.nodes)
      .filter((n) => n.type === "table" && n.folderId === f.id)
      .map((n) => n.id),
  };
}

export function executeListTableFolders(job: McpJob, deps: FolderJobDeps): FolderJobOutcome {
  const state = deps.getState();
  return {
    result: {
      project_id: job.project_id,
      folders: (state.tableFolders ?? []).map((f) => folderView(state, f)),
      // A table naming a folder that no longer exists is ungrouped,
      // never hidden (groupTablesByFolder's rule, sweep 159).
      ungrouped_table_ids: Object.values(state.nodes)
        .filter(
          (n) =>
            n.type === "table" &&
            (!n.folderId || !(state.tableFolders ?? []).some((f) => f.id === n.folderId)),
        )
        .map((n) => n.id),
    },
  };
}

export function executeCreateTableFolder(job: McpJob, deps: FolderJobDeps): FolderJobOutcome {
  const args = argsOf(job);
  const name = reqStr(job, args, "name");
  if (!name.trim()) throw jobErr(job, `“name” must not be blank.`);
  const color = optColor(job, args) ?? "blue";
  const tableId = args.table_id === undefined || args.table_id === null ? undefined : reqStr(job, args, "table_id");
  const state = deps.getState();
  if (tableId) {
    const table = state.nodes[tableId];
    if (!table || table.type !== "table") throw jobErr(job, `no table with id “${tableId}”.`);
  }
  // The store numbers a colliding name ("Assays (2)") via
  // uniqueFolderName over its current folders (the createFolder
  // reducer), so compute that name BEFORE dispatching, from the same
  // list: in the real app getState reads latest.current, which only
  // updates post-render, so a synchronous read-back after dispatch
  // still sees the pre-dispatch state and would report the requested
  // name (sweep 160).
  const expectedName = uniqueFolderName(name.trim(), state.tableFolders ?? []);
  const id = need(job, deps.createFolder, "create a table folder")(name.trim(), color, tableId);
  const created = (deps.getState().tableFolders ?? []).find((f) => f.id === id);
  return {
    result: {
      project_id: job.project_id,
      folder_id: id,
      name: created?.name ?? expectedName,
      color: created?.color ?? color,
      ...(tableId ? { table_id: tableId } : {}),
    },
    created: { folder_id: id },
  };
}

export function executeUpdateTableFolder(job: McpJob, deps: FolderJobDeps): FolderJobOutcome {
  const args = argsOf(job);
  const folderId = reqStr(job, args, "folder_id");
  const state = deps.getState();
  const folder = reqFolder(job, state, folderId);
  // Validate every field (and resolve every store action the update
  // will need) before mutating anything: a bad colour or collapsed
  // value must not leave an earlier rename already applied.
  let name: string | undefined;
  if (args.name !== undefined && args.name !== null) {
    name = reqStr(job, args, "name").trim();
    if (!name) throw jobErr(job, `“name” must not be blank.`);
    if ((state.tableFolders ?? []).some((f) => f.id !== folderId && f.name === name))
      throw jobErr(job, `a table folder named “${name}” already exists — folder names stay unique.`);
  }
  const color = optColor(job, args);
  let collapsed: boolean | undefined;
  if (args.collapsed !== undefined && args.collapsed !== null) {
    if (typeof args.collapsed !== "boolean") throw jobErr(job, `“collapsed” must be true or false.`);
    collapsed = args.collapsed;
  }
  if (name === undefined && color === undefined && collapsed === undefined)
    throw jobErr(job, `nothing to update — pass “name”, “color” and/or “collapsed”.`);
  // The store no-ops a same-value rename/recolour/collapse, so only
  // apply (and report) fields that actually differ; an all-no-op
  // update succeeds with an empty changed list.
  const rename =
    name !== undefined && name !== folder.name ? need(job, deps.renameFolder, "rename a table folder") : undefined;
  const recolor =
    color !== undefined && color !== folder.color ? need(job, deps.setFolderColor, "recolor a table folder") : undefined;
  const setCollapsed =
    collapsed !== undefined && collapsed !== (folder.collapsed === true)
      ? need(job, deps.setFolderCollapsed, "collapse a table folder")
      : undefined;
  const changed: string[] = [];
  if (rename && name !== undefined) {
    rename(folderId, name);
    changed.push("name");
  }
  if (recolor && color !== undefined) {
    recolor(folderId, color);
    changed.push("color");
  }
  if (setCollapsed && collapsed !== undefined) {
    setCollapsed(folderId, collapsed);
    changed.push("collapsed");
  }
  return { result: { project_id: job.project_id, folder_id: folderId, previous_name: folder.name, changed } };
}

export function executeDeleteTableFolder(job: McpJob, deps: FolderJobDeps): FolderJobOutcome {
  const args = argsOf(job);
  const folderId = reqStr(job, args, "folder_id");
  const state = deps.getState();
  const folder = reqFolder(job, state, folderId);
  const kept = folderView(state, folder).table_ids;
  need(job, deps.deleteFolder, "delete a table folder")(folderId);
  return {
    result: { project_id: job.project_id, folder_id: folderId, name: folder.name, deleted: true, tables_kept_ungrouped: kept },
  };
}

export function executeSetTableFolder(job: McpJob, deps: FolderJobDeps): FolderJobOutcome {
  const args = argsOf(job);
  const tableId = reqStr(job, args, "table_id");
  const state = deps.getState();
  const table = state.nodes[tableId];
  if (!table || table.type !== "table") throw jobErr(job, `no table with id “${tableId}”.`);
  const folderId =
    args.folder_id === undefined || args.folder_id === null ? null : reqStr(job, args, "folder_id");
  if (folderId) reqFolder(job, state, folderId);
  need(job, deps.setTableFolder, "move a table into a folder")(tableId, folderId);
  return {
    result: {
      project_id: job.project_id,
      table_id: tableId,
      table_name: table.name,
      folder_id: folderId,
      previous_folder_id: table.folderId ?? null,
    },
  };
}
