// Tab jobs for the MCP dispatcher (seq 468, 2.0.16): the four tools
// `titer_list_tabs`, `titer_open_tab`, `titer_close_tab` and
// `titer_activate_tab`, on the TITER-468 store actions (the tab bar's
// openTab / closeTab / activateTab, and getTabEntries for the list).
//
// The dispatcher is the authority here, not Rust: it has the live tab
// state, so it validates the tab id against the open tabs and reads the
// dirty flag before a close. Rust only resolves the project (which picks
// the window) and passes the raw JSON args through (same split as L2's
// `mcp-document.ts` and L6's `mcp-graphs.ts`).
//
// Closing mirrors `titer_close_project`'s save question, at tab
// granularity: a dirty tab with no `save` answers `needs_confirm`
// instead of closing; `save: "save"` activates the tab and saves it back
// in its current format first (an untitled tab has no file, so the save
// throws plainly and the tab stays open); `save: "discard"` drops the
// edits. Closing the last tab leaves a fresh blank tab — a window never
// has zero tabs — and the result says so.
import type { McpJob } from "../native";
import { argsOf, jobErr, need } from "./mcp-job-helpers";
import {
  executeSaveProject,
  type DocumentDeps,
} from "./mcp-document";
import { adjacentProjectTab, type ProjectTabInfo } from "./use-project-store";

/** What one tab job reports: the tool's output. */
export interface TabsJobOutcome {
  result: Record<string, unknown>;
}

/** What a tab job needs from the app. The hook passes the real store
 *  actions; a harness driving only `noop` / `run-analysis` may omit
 *  them, and a tab job then errors plainly. */
export interface TabsJobDeps {
  /** Every tab's id + title + path + dirty flag, in tab-bar order. */
  getTabEntries?: () => ProjectTabInfo[];
  /** Open a blank tab or a copy of the active project. Returns the new tab's id. */
  openTab?: (duplicate?: boolean) => string;
  /** Close a tab unconditionally (the caller asks about unsaved changes
   *  first — see `executeCloseTab`). Closing the last tab leaves a fresh
   *  blank tab. */
  closeTab?: (tabId: string) => void;
  /** Make a tab active. */
  activateTab?: (tabId: string) => void;
  /** Move a tab to a tab-bar position (seq 964 audit remainder). */
  moveTab?: (tabId: string, toIndex: number) => void;
  /** Wait for the store to settle after a dispatch, so a
   *  `getTabEntries()` read sees the dispatched change. In the app this
   *  is two macrotasks (React flushes the render + layout effects before
   *  them); a harness driving the reducer synchronously leaves it out
   *  (a no-op). */
  flush?: () => Promise<void>;
  /** The document deps the close-save path saves through. `getState`
   *  reads the ACTIVE tab, so the save runs after the activate + flush. */
  document?: DocumentDeps;
}

function reqStr(job: McpJob, args: Record<string, unknown>, name: string): string {
  const value = args[name];
  if (value === undefined || value === null) throw jobErr(job, `needs “${name}”.`);
  if (typeof value !== "string" || value === "") throw jobErr(job, `“${name}” must be a non-empty string.`);
  return value;
}

function optStr(job: McpJob, args: Record<string, unknown>, name: string): string | undefined {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw jobErr(job, `“${name}” must be a string.`);
  return value;
}

/** The tab a tab job names, or a plain error pointing at the list. */
function reqTab(job: McpJob, entries: ProjectTabInfo[], tabId: string): ProjectTabInfo {
  const tab = entries.find((t) => t.id === tabId);
  if (!tab) throw jobErr(job, `has no tab with id “${tabId}” — run titer_list_tabs to see the open tabs.`);
  return tab;
}

function listEntries(job: McpJob, deps: TabsJobDeps): ProjectTabInfo[] {
  return need(job, deps.getTabEntries, "list the tabs")();
}

/** One tab as the tools report it: the tab bar's row, plus whether it
 *  is the active one. */
function tabEntry(tab: ProjectTabInfo): Record<string, unknown> {
  return { id: tab.id, title: tab.title, file_path: tab.filePath, is_dirty: tab.isDirty, active: tab.active };
}

/** `titer_list_tabs`: the window's open tabs, in tab-bar order, with
 *  the active tab named. Read-only: no store action runs. */
export function executeListTabs(job: McpJob, deps: TabsJobDeps): TabsJobOutcome {
  const entries = listEntries(job, deps);
  const active = entries.find((t) => t.active);
  return {
    result: {
      project_id: job.project_id,
      active_tab_id: active?.id ?? null,
      tabs: entries.map(tabEntry),
    },
  };
}

/** `titer_open_tab`: a new blank tab, made active. The id comes back
 *  from the store action itself (minted before the dispatch), and the
 *  title is read back after the settle — a blank tab reads "Untitled". */
export async function executeOpenTab(job: McpJob, deps: TabsJobDeps): Promise<TabsJobOutcome> {
  const duplicate = job.args == null ? undefined : argsOf(job).duplicate_active;
  if (duplicate !== undefined && typeof duplicate !== "boolean") {
    throw jobErr(job, "“duplicate_active” must be a boolean.");
  }
  const id = need(job, deps.openTab, "open a tab")(duplicate === true);
  await deps.flush?.();
  const entries = listEntries(job, deps);
  const tab = reqTab(job, entries, id);
  return {
    result: {
      project_id: job.project_id,
      tab_id: id,
      title: tab.title,
      active_tab_id: id,
      tab_count: entries.length,
    },
  };
}

/** `titer_activate_tab`: make a tab active — the tab bar, the sidebar
 *  and the next tool call's project switch to its project. Activating
 *  the tab that is already active is a no-op success. */
export async function executeActivateTab(job: McpJob, deps: TabsJobDeps): Promise<TabsJobOutcome> {
  const args = argsOf(job);
  const direction = optStr(job, args, "direction");
  const before = listEntries(job, deps);
  let tabId: string;
  if (direction === undefined) {
    tabId = reqStr(job, args, "tab_id");
  } else {
    if (direction !== "next" && direction !== "previous") throw jobErr(job, "“direction” must be “next” or “previous”.");
    if (args.tab_id != null) throw jobErr(job, "accepts either “tab_id” or “direction”.");
    const adjacent = adjacentProjectTab(before, direction);
    if (!adjacent) throw jobErr(job, "has no active tab.");
    tabId = adjacent;
  }
  const tab = reqTab(job, before, tabId);
  need(job, deps.activateTab, "activate a tab")(tabId);
  await deps.flush?.();
  return {
    result: {
      project_id: job.project_id,
      tab_id: tabId,
      title: tab.title,
      active_tab_id: tabId,
    },
  };
}

/** `titer_move_tab`: move a tab to a 0-based tab-bar position
 *  (clamped to the bar, as the tab drag does). The active tab does
 *  not change. */
export async function executeMoveTab(job: McpJob, deps: TabsJobDeps): Promise<TabsJobOutcome> {
  const args = argsOf(job);
  const tabId = reqStr(job, args, "tab_id");
  const toIndex = args.to_index;
  if (typeof toIndex !== "number" || !Number.isInteger(toIndex))
    throw jobErr(job, "“to_index” must be an integer tab-bar position (0-based).");
  const before = listEntries(job, deps);
  const tab = reqTab(job, before, tabId);
  const fromIndex = before.findIndex((t) => t.id === tabId);
  need(job, deps.moveTab, "move a tab")(tabId, toIndex);
  await deps.flush?.();
  const after = listEntries(job, deps);
  return {
    result: {
      project_id: job.project_id,
      tab_id: tabId,
      title: tab.title,
      from_index: fromIndex,
      to_index: after.findIndex((t) => t.id === tabId),
      tabs: after.map(tabEntry),
    },
  };
}

/** `titer_close_tab`: close a tab — with the close-project save
 *  question (see the module docs). A clean tab closes outright; a dirty
 *  tab with no `save` answers `needs_confirm` instead of closing. */
export async function executeCloseTab(job: McpJob, deps: TabsJobDeps): Promise<TabsJobOutcome> {
  const args = argsOf(job);
  const tabId = reqStr(job, args, "tab_id");
  const save = optStr(job, args, "save");
  if (save !== undefined && save !== "save" && save !== "discard") {
    throw jobErr(job, `“save” must be "save" or "discard" — use "save" or "discard", or omit it to be asked.`);
  }
  const before = listEntries(job, deps);
  const tab = reqTab(job, before, tabId);
  if (tab.isDirty && save === undefined) {
    return {
      result: {
        project_id: job.project_id,
        closed: false,
        needs_confirm: true,
        warning: "unsaved changes",
        tab_id: tabId,
        title: tab.title,
      },
    };
  }
  if (save === "save") {
    // The save reads the ACTIVE tab, so the tab is activated first and
    // the settle lets the store follow before the save reads it back.
    // An untitled tab has no file: the save throws plainly and the tab
    // stays open, like a close-project save.
    need(job, deps.activateTab, "activate a tab")(tabId);
    await deps.flush?.();
    const document = need(job, deps.document, "save a tab");
    await executeSaveProject(document, {}, job.project_id);
  }
  const wasLast = before.length === 1;
  need(job, deps.closeTab, "close a tab")(tabId);
  await deps.flush?.();
  const after = listEntries(job, deps);
  const active = after.find((t) => t.active);
  return {
    result: {
      project_id: job.project_id,
      closed: true,
      closed_tab_id: tabId,
      closed_title: tab.title,
      active_tab_id: active?.id ?? null,
      tab_count: after.length,
      ...(wasLast ? { note: "Closing the last tab opened a fresh blank tab." } : {}),
    },
  };
}
