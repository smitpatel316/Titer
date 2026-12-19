import type { ProjectNode } from "../store/types";
import { containsBidiOrControl, tableDigest } from "../lib/release-source";
import { operationContext, requireOperation } from "../services/context";
import type { PluginRecord } from "../marketplace/loader-port";

/** The open dock, keyed by plugin id + tab — never by a captured
 *  record object, which the store replaces on every lifecycle
 *  transition. The live record is resolved on each render. */
export function workspaceRecords(
  installed: PluginRecord[],
  node?: ProjectNode,
  nodes?: Record<string, ProjectNode>,
) {
  // A child analysis/graph inherits its parent table/sample's panels:
  // navigating table -> child must not unmount an open dock (M9).
  const chain: ProjectNode[] = [];
  for (let current = node; current; current = current.parentId ? nodes?.[current.parentId] : undefined) {
    chain.push(current);
    if (chain.length > 16) break;
  }
  return installed.filter(({ status, manifest }) => {
    if (status !== "enabled" || !manifest.entry) return false;
    switch (manifest.workspacePanel) {
      case "flow":
        return chain.some((n) => !!n.flowSample);
      case "table":
        return chain.some((n) => n.type === "table");
      case "project":
        return true;
      default:
        return false;
    }
  });
}

export interface DockOpen {
  pluginId: string;
  tab: string;
}

export function dockSelection(
  opened: DockOpen | undefined,
  records: readonly PluginRecord[],
  activeTabId: string,
): PluginRecord | undefined {
  if (!opened || opened.tab !== activeTabId) return undefined;
  return records.find((r) => r.manifest.id === opened.pluginId);
}

/** What a context-menu open captured when the menu was built: the
 *  tab, the node and the plugin id. Native menus can outlive all
 *  three, so the action revalidates them live (and relaunches the
 *  frame) instead of trusting a captured record or session. */
export interface MenuCapture {
  tab: string;
  nodeId: string;
  pluginId: string;
}

export function menuCapture(tab: string, nodeId: string, record: PluginRecord): MenuCapture {
  return { tab, nodeId, pluginId: record.manifest.id };
}

export function menuCaptureLive(
  capture: MenuCapture,
  activeTabId: string,
  node: ProjectNode | undefined,
  records?: readonly PluginRecord[],
): boolean {
  if (capture.tab !== activeTabId || !node) return false;
  return records === undefined || records.some((r) => r.manifest.id === capture.pluginId);
}

/** Workspace panels that cannot run on this build but would be
 *  dock-eligible for `node` if they could (M7): the dock actions bar
 *  alerts with the incompatibility reason instead of the panel
 *  vanishing silently. Eligibility mirrors workspaceRecords. */
export function incompatiblePanels(
  installed: readonly PluginRecord[],
  node?: ProjectNode,
  nodes?: Record<string, ProjectNode>,
): PluginRecord[] {
  // Mirror workspaceRecords' parent chain (sweep 142): a child
  // graph/analysis of a table or sample is dock-eligible there, so
  // its incompatible panel must alert there too, not vanish.
  const chain: ProjectNode[] = [];
  for (let current = node; current; current = current.parentId ? nodes?.[current.parentId] : undefined) {
    chain.push(current);
    if (chain.length > 16) break;
  }
  return installed.filter(({ status, manifest }) => {
    if (status !== "incompatible" || !manifest.entry) return false;
    switch (manifest.workspacePanel) {
      case "flow":
        return chain.some((n) => !!n.flowSample);
      case "table":
        return chain.some((n) => n.type === "table");
      case "project":
        return true;
      default:
        return false;
    }
  });
}

const sites = ["https://labforge.smitpatel.net", "https://labforge-staging.smitpatel.net"];
export function reviewTarget(id: string, hosts: readonly string[], url: string) {
  if (id !== "titer.labforge") return null;
  const origin = sites.find((site) => hosts.includes(site) && url.startsWith(site + "/#review/"));
  if (!origin) return null;
  const reviewId = url.slice(origin.length + "/#review/".length);
  return /^[a-zA-Z0-9_-]{1,128}$/.test(reviewId) ? { origin, reviewId } : null;
}

interface SnapshotState {
  revision: number;
  activeNodeId: string | null;
  nodes: Record<string, ProjectNode>;
}

export function snapshotHost(
  get: () => SnapshotState,
  tab: () => string,
  allowed: () => boolean,
  /** The consent surface also receives a short form of the table
   *  fingerprint about to be shared, so the dialog can show it. */
  confirm: (name: string, rows: number, columns: number, digestShort: string) => Promise<boolean>,
) {
  let captured: { id: string; node: ProjectNode; state: SnapshotState; project: string } | undefined;
  return async (args: unknown) => {
    if (!allowed()) throw new Error("This extension no longer has access.");
    const { action, snapshotId } = (args ?? {}) as Record<string, unknown>;
    const state = get();
    const node = state.activeNodeId && state.nodes[state.activeNodeId];
    if (action === "check") {
      return {
        current:
          !!captured &&
          captured.id === snapshotId &&
          captured.node === node &&
          captured.project === tab() &&
          captured.state === state,
      };
    }
    if (action !== "capture" || !node || node.type !== "table" || !node.data || !node.tableType) {
      throw new Error("Select a data table in Titer first.");
    }
    const { data, tableType } = node;
    if (
      !data.columns.length ||
      !data.rows.length ||
      data.rows.length > 10000 ||
      data.columns.length > 128 ||
      data.rows.length * data.columns.length > 100000
    )
      throw new Error("Choose a smaller, nonempty table.");
    // Bound the input before allocating serialized bytes or asking the user.
    let size = 0;
    for (const row of [data.columns, ...data.rows]) {
      if (row.length > data.columns.length) throw new Error("Unexpected data outside the selected columns.");
      for (const cell of row) {
        size += cell?.length ?? 0;
        if (size > 1_000_000) throw new Error("Choose a smaller table.");
      }
    }
    if (containsBidiOrControl(node.name)) {
      throw new Error("This table's name contains characters that cannot be shown safely in a confirmation. Rename the table first.");
    }
    const id = crypto.randomUUID();
    const ctx = operationContext("plugin", () => ({ projectId: tab(), revision: get().revision }), id, ["read-table"]);
    const digest = await tableDigest(tableType, data);
    requireOperation(ctx, "read-table", true);
    if (get() !== state || !allowed()) throw new Error("The table or permissions changed. Select it again.");
    if (!(await confirm(node.name, data.rows.length, data.columns.length, digest.slice(0, 12)))) throw new Error("Table capture cancelled.");
    requireOperation(ctx, "read-table", true);
    if (get() !== state || !allowed()) throw new Error("The table or permissions changed. Select it again.");
    captured = { id, node, state, project: ctx.projectId };
    // postMessage copies only this explicit selection. No paths, other sheets or freeform metadata.
    return {
      snapshotId: id,
      tableName: node.name,
      tableType,
      revision: state.revision,
      tableSha256: digest,
      columns: [data.rowTitleHeader ?? data.columns[0], ...data.columns.slice(1)],
      rows: data.rows,
      excluded: data.excluded ?? [],
      derived: !!(data.calculated?.length || data.summary || data.rowGroups?.length ||
        (data.cellFormulas && Object.keys(data.cellFormulas).length) || data.linkedPaste || data.simulation),
    };
  };
}

// An independent read-only extension can inspect the current sample without
// gaining access to events, the instrument, user metadata or source paths.
export function flowSummary(node?: ProjectNode) {
  if (!node?.flowSample) throw new Error("Select a flow sample in Titer.");
  const { eventCount, parameters } = node.flowSample;
  return { eventCount, channels: parameters.map((p) => p.name) };
}
