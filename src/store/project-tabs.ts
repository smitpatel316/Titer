// Multi-tab workspace state & reducer helpers for `use-project-store.tsx`.
import { fileTitle } from "../lib/paths";
import { withoutImportOperationId } from "../lib/release-source";
import { GRAPH_ANALYSIS_ID_KEYS } from "../lib/template";
import type { ProjectNode } from "./types";
import type { Action, ProjectState } from "./use-project-store";

export interface ProjectTabInfo {
  id: string;
  title: string;
  filePath: string | null;
  isDirty: boolean;
  /** Whether this is the window's active tab (seq 468: the MCP tab
   *  tools report it, so the list names the active tab without a
   *  second read). */
  active: boolean;
}

export interface TabsState {
  tabs: Record<string, ProjectState>;
  /** Tab order, as the tab bar shows it. */
  order: string[];
  activeId: string;
}

export type TabsAction =
  /** A new blank tab, made active. `id` is minted by the caller (openTab),
   *  so the caller knows the tab before the load that fills it lands. */
  | { type: "openTab"; id: string; duplicate?: boolean }
  /** Close a tab. Closing the active tab activates its right neighbour,
   *  else its left one. Closing the last tab leaves a fresh blank tab —
   *  a window never has zero tabs. Unconditional: the caller (the tab
   *  bar) asks about unsaved changes first. */
  | { type: "closeTab"; id: string }
  | { type: "activateTab"; id: string }
  /** Move a tab to `toIndex` in the order (clamped). */
  | { type: "moveTab"; id: string; toIndex: number }
  /** Apply a project action to one named tab instead of the active one
   *  (a load landing in a tab the user has since left, a background save
   *  of an inactive tab). */
  | { type: "applyToTab"; tabId: string; action: Action };

export function newTabId(): string {
  return `tab_${Math.random().toString(36).slice(2, 10)}`;
}

/** A tab's title: the script-set project name, else the file's name,
 *  else "Untitled". */
export function tabTitle(state: ProjectState): string {
  return state.projectName ?? (state.filePath ? fileTitle(state.filePath) : null) ?? "Untitled";
}

/** The tab bar's rows, in order. Tabs that would read the same get
 *  " (2)", " (3)"… — two files with one name stay distinguishable. */
export function tabInfos(state: TabsState): ProjectTabInfo[] {
  const seen = new Map<string, number>();
  return state.order.map((id) => {
    const tab = state.tabs[id];
    const base = tabTitle(tab);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { id, title: n > 1 ? `${base} (${n})` : base, filePath: tab.filePath, isDirty: tab.isDirty, active: id === state.activeId };
  });
}

/** The neighbouring project tab in display order. */
export function adjacentProjectTab(
  tabs: readonly Pick<ProjectTabInfo, "id" | "active">[],
  direction: "next" | "previous",
): string | undefined {
  const index = tabs.findIndex((tab) => tab.active);
  if (index < 0) return undefined;
  const offset = direction === "next" ? 1 : -1;
  return tabs[(index + offset + tabs.length) % tabs.length]?.id;
}

export function createTabsMachine(deps: {
  makeInitialState: () => ProjectState;
  reducer: (state: ProjectState, action: Action) => ProjectState;
  uniqueNodeId: (base: string, nodes: Record<string, ProjectNode>) => string;
  /** Forget a closing tab's derived table caches (L8): closeTab drops
   *  the state without a load dispatch, so nothing else evicts its
   *  versions and the strong diff registry would pin them. Optional
   *  so test machines keep working without cache plumbing. */
  evictStateCaches?: (state: ProjectState) => void;
}) {
  const { makeInitialState, reducer, uniqueNodeId, evictStateCaches } = deps;

  function makeInitialTabsState(): TabsState {
    const id = newTabId();
    return { tabs: { [id]: makeInitialState() }, order: [id], activeId: id };
  }

  function duplicateProjectTab(source: ProjectState, tabId: string): ProjectState {
    const copy = structuredClone({
      nodes: source.nodes,
      rootOrder: source.rootOrder,
      childOrder: source.childOrder,
      activeNodeId: source.activeNodeId,
      scripts: source.scripts,
      savedLayouts: source.savedLayouts,
      tableFolders: source.tableFolders,
      fileUnknowns: source.fileUnknowns,
      projectUnknowns: source.projectUnknowns,
    });
    // A duplicated tab is a new project: its tables keep release
    // provenance but must not carry the import operation id, or a
    // retry scan in the copy could answer with the copy's table as
    // the original import's receipt (same stripping as duplicateNode).
    for (const node of Object.values(copy.nodes)) {
      if (node.releaseSource) node.releaseSource = withoutImportOperationId(node.releaseSource);
    }
    // Results are cached by analysis id within a window, including across tabs.
    const analysisIds = new Map<string, string>();
    for (const node of Object.values(copy.nodes)) {
      if (node.type !== "analysis") continue;
      const id = uniqueNodeId(`${node.id}_${tabId}`, copy.nodes);
      analysisIds.set(node.id, id);
      delete copy.nodes[node.id];
      node.id = id;
      copy.nodes[id] = node;
    }
    const remap = (id: string) => analysisIds.get(id) ?? id;
    for (const node of Object.values(copy.nodes)) {
      const options = node.graphOptions;
      if (!options) continue;
      for (const key of GRAPH_ANALYSIS_ID_KEYS) {
        const id = options[key];
        if (typeof id === "string") options[key] = remap(id);
      }
      if (options.sigAnalysisIds) options.sigAnalysisIds = options.sigAnalysisIds.map(remap);
    }
    return reducer(makeInitialState(), {
      type: "load",
      ...copy,
      rootOrder: copy.rootOrder.map(remap),
      childOrder: Object.fromEntries(Object.entries(copy.childOrder).map(([id, children]) => [remap(id), children.map(remap)])),
      activeNodeId: copy.activeNodeId && remap(copy.activeNodeId),
      projectName: `${tabTitle(source)} copy`,
      filePath: null,
      edited: true,
    });
  }

  function tabsReducer(state: TabsState, action: Action | TabsAction): TabsState {
    switch (action.type) {
      case "openTab": {
        if (state.tabs[action.id]) return state;
        return {
          tabs: {
            ...state.tabs,
            [action.id]: action.duplicate ? duplicateProjectTab(state.tabs[state.activeId], action.id) : makeInitialState(),
          },
          order: [...state.order, action.id],
          activeId: action.id,
        };
      }
      case "closeTab": {
        if (!state.tabs[action.id] || state.order.length === 0) return state;
        if (state.order.length === 1) {
          // The last tab goes, a fresh blank one takes its place.
          evictStateCaches?.(state.tabs[action.id]);
          const id = newTabId();
          return { tabs: { [id]: makeInitialState() }, order: [id], activeId: id };
        }
        evictStateCaches?.(state.tabs[action.id]);
        const order = state.order.filter((id) => id !== action.id);
        const tabs = { ...state.tabs };
        delete tabs[action.id];
        let activeId = state.activeId;
        if (activeId === action.id) {
          const at = state.order.indexOf(action.id);
          activeId = order[Math.min(at, order.length - 1)];
        }
        return { tabs, order, activeId };
      }
      case "activateTab": {
        if (!state.tabs[action.id] || state.activeId === action.id) return state;
        return { ...state, activeId: action.id };
      }
      case "moveTab": {
        const from = state.order.indexOf(action.id);
        if (from < 0) return state;
        const to = Math.max(0, Math.min(action.toIndex, state.order.length - 1));
        if (from === to) return state;
        const order = [...state.order];
        order.splice(from, 1);
        order.splice(to, 0, action.id);
        return { ...state, order };
      }
      case "applyToTab": {
        const tab = state.tabs[action.tabId];
        if (!tab) return state;
        const next = reducer(tab, action.action);
        if (next === tab) return state;
        return { ...state, tabs: { ...state.tabs, [action.tabId]: next } };
      }
      default: {
        const active = state.tabs[state.activeId];
        const next = reducer(active, action);
        if (next === active) return state;
        return { ...state, tabs: { ...state.tabs, [state.activeId]: next } };
      }
    }
  }

  return { makeInitialTabsState, duplicateProjectTab, tabsReducer };
}
