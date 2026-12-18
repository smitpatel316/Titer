// The plugin host mount (diff (5)): the dialog that shows an enabled
// plugin's Isolation panel, and the hook that builds its host router.
//
// The frame itself is launched by the marketplace store when the plugin
// is enabled (`MarketplaceStore.confirmEnable` launches it from the
// entry source persisted on the installed record, seq 598) and
// relaunched on startup from the same record. This file is the other
// half of the mount: the panel dialog renders the live session through
// `PluginIsolationWebview`, and the router built here — the app's real
// seams (live store, job dispatch, save dialog, link opener) — is
// passed as `host`, so the frame's calls reach the app through
// `interceptPluginCall`.
//
// The dialog opens from the marketplace's "Open" button, via the
// `plugin-panel` selector kind; it renders from AppShell next to the
// marketplace dialog.
import * as React from "react";
import { save } from "@tauri-apps/plugin-dialog";
import { dialogGate } from "../lib/dialog-gate";
import { Dialog } from "../ui/dialog";
import { openUrl, writeFile } from "../native";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { executeJob, waitForRevision, type JobDeps } from "../store/mcp-dispatch";
import type { McpJob } from "../native";
import type { ProjectNode, TableData } from "../store/types";
import { seriesKeyOf } from "../lib/columns";
import { getMarketplaceStore } from "../marketplace/wiring";
import type { MarketplaceStore } from "../marketplace/store";
import { buildPluginHostRouterFor, type PluginHostDeps, type PluginHostIdentity } from "./plugin-host";
import { createInvokeFetchHopTransport } from "./host-fetch";
import type { PluginDispatchFn } from "./host-import";
import { getPluginWebview, type PluginHostHandler } from "./isolation";
import { PluginIsolationNotice, PluginIsolationWebview } from "./isolation-view";

/** Resolve a table from the live store: the named table, or the active
 *  one when no id is given. Throws plainly when there is no table. */
function resolveTable(
  getState: () => { nodes: Record<string, ProjectNode>; activeNodeId: string | null },
  tableId?: string,
): { tableId: string; node: ProjectNode; data: TableData } {
  const state = getState();
  const node =
    tableId !== undefined
      ? state.nodes[tableId]
      : state.activeNodeId !== null
        ? state.nodes[state.activeNodeId]
        : undefined;
  if (node === undefined) throw new Error("No table is open.");
  if (node.data === undefined) throw new Error(`“${node.name}” has no table data.`);
  return { tableId: node.id, node, data: node.data };
}

/**
 * Build the plugin host router for one enabled plugin, bound to the
 * app's real seams. Returns null when there is no plugin to serve
 * (the panel is closed) — the router is only built while a panel is
 * open. The dispatch seam is the same `executeJob` path the MCP
 * dispatcher uses, bound to the open project.
 */
export function usePluginHostRouter(identity: PluginHostIdentity | null): PluginHostHandler | null {
  const store = useProjectStore();
  const actions = useProjectActions();
  // Captured once: both read the latest state through refs (`get` reads
  // `latest.current`; the actions are memoised once in the provider), so
  // the router below never goes stale.
  const getState = store.get;
  const cacheAnalysisResult = actions.cacheAnalysisResult;
  const createAnalysis = actions.createAnalysis;
  const createPluginAnalysis = actions.createPluginAnalysis;
  const renameNode = actions.renameNode;
  const setAnalysisParams = actions.setAnalysisParams;
  // The table branches dispatch through these actions; after a dispatch
  // they need the store to have settled before reading the new state
  // back — two macrotasks, by which time React has flushed the render
  // and the layout effects that keep `latest` current. The read-back
  // branches wait on the store's monotonic `revision` instead (the
  // v1.6 race fix). Copied from `useMcpJobDispatcher` — the router's
  // dispatch is the same job path, so it settles the same way.
  const flush = () => new Promise<void>((resolve) => setTimeout(() => setTimeout(resolve, 0), 0));
  const flushUntilRevision = async (before: number, timeoutMs = 2000) => {
    await flush();
    await waitForRevision(() => getState().revision, before, timeoutMs);
  };

  const dispatch: PluginDispatchFn = async (action, args) => {
    const job: McpJob = {
      job_id: crypto.randomUUID(),
      // The frontend has no project UUID — identity is the file path, and
      // the id is only echoed in results, so the path is enough.
      project_id: getState().filePath ?? "untitled",
      action,
      args,
      status: "queued",
    };
    const jobDeps: JobDeps = {
      getState,
      cacheAnalysisResult,
      createAnalysis,
      createPluginAnalysis,
      renameNode,
      setAnalysisParams,
      actions,
      flush,
      flushUntilRevision,
    };
    const completion = await executeJob(job, jobDeps);
    return completion.result;
  };

  const readTable = async (args: { tableId?: string }): Promise<unknown> => {
    const { tableId, node, data } = resolveTable(getState, args.tableId);
    return { tableId, name: node.name, columns: data.columns, rows: data.rows };
  };

  const readColumns = async (args: { tableId?: string }): Promise<unknown> => {
    const { tableId, node, data } = resolveTable(getState, args.tableId);
    return {
      tableId,
      tableName: node.name,
      name: node.name,
      columns: data.columns.map((name) => ({ id: seriesKeyOf(name), name })),
    };
  };

  const saveFile = async (args: {
    filename: string;
    dataBase64?: string;
    data?: ArrayBuffer;
    contentType?: string;
  }): Promise<unknown> => {
    const dot = args.filename.lastIndexOf(".");
    const ext = dot > 0 && dot < args.filename.length - 1 ? args.filename.slice(dot + 1) : undefined;
    // Through the dialog gate (seq 750): a plugin save panel must not
    // present over render/export churn either.
    const path = await dialogGate.runDialog("pluginSaveFile", () =>
      save({
        title: `Save ${args.filename}`,
        defaultPath: args.filename,
        filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : undefined,
      }),
    );
    if (typeof path !== "string") throw new Error("Save cancelled.");
    const bytes =
      args.data !== undefined
        ? new Uint8Array(args.data)
        : Uint8Array.from(atob(args.dataBase64 ?? ""), (c) => c.charCodeAt(0));
    await writeFile(path, bytes);
    return { path };
  };

  const openLink = async (args: { url: string }): Promise<unknown> => {
    await openUrl(args.url);
    return { ok: true };
  };

  if (identity === null) return null;
  const deps: PluginHostDeps = {
    dispatch,
    readTable,
    readColumns,
    saveFile,
    openLink,
    // Med #31: WKWebView hides manual-redirect responses, so the fetch
    // broker's hops go through the Rust single-hop transport.
    fetchHopTransport: createInvokeFetchHopTransport(),
  };
  return buildPluginHostRouterFor(identity, deps);
}

/**
 * The plugin panel dialog: an enabled plugin's Isolation frame, with
 * its host router. Opened from the marketplace's "Open" button via the
 * `plugin-panel` selector kind. When the frame isn't running — a
 * pre-2.0.10 record whose entry source was never persisted, or a
 * launch that failed — opening the panel recovers it
 * (`relaunchPanelFrame`: launch from the record, or re-download the
 * entry source from the index), so the user never has to reinstall to
 * get the panel back. A plugin with no entry file has no panel to
 * start, and the dialog says so plainly instead of rendering an empty
 * frame.
 */
export function PluginPanelDialog(): React.JSX.Element {
  const { selector, closeSelector } = useProjectStore();
  const open = selector?.kind === "plugin-panel";
  const pluginId = open ? selector.pluginId : null;
  const [store, setStore] = React.useState<MarketplaceStore | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [startingPanel, setStartingPanel] = React.useState(false);
  // Sweep 136 L4: a rejected heal (e.g. uninstall racing the relaunch
  // into requireInstalled) surfaces here, tagged with its plugin so a
  // later open of another plugin never shows a stale error.
  const [healError, setHealError] = React.useState<{ pluginId: string; message: string } | null>(null);
  // Bumped when a relaunch settles so the render below re-reads the
  // live session (a replaced frame must be picked up even when no
  // starting state was shown — sweep 135).
  const [, setHealTick] = React.useState(0);
  const healAttempted = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    // Sweep 137: a previous open's load failure must not outrank a
    // later successful load — getMarketplaceStore drops its cached
    // rejection so a retry can succeed (seq 518), but loadError was
    // never cleared, so the stale error rendered forever after.
    setLoadError(null);
    getMarketplaceStore()
      .then((s) => {
        if (!cancelled) {
          setStore(s);
          setLoadError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const record = pluginId !== null ? store?.getInstalled(pluginId) : undefined;
  const session = pluginId !== null ? getPluginWebview(pluginId) : undefined;

  // Seq 598: the frame should already be running (launched on enable,
  // relaunched on startup), but a pre-2.0.10 record has no persisted
  // entry source to relaunch from — recover it once, on Open, rather
  // than showing an empty panel. Sweep 134: route through
  // relaunchPanelFrame on EVERY open, even when a frame is running —
  // its reuse rules return the running session only when the project
  // binding (seq 756) still matches the open project, and recreate
  // it otherwise; skipping the call for a running frame left a
  // session bound to a project the user had since left serving this
  // panel. A failed recovery falls through to the plain message.
  React.useEffect(() => {
    if (!open) {
      healAttempted.current = null;
      // Sweep 136 L4: closing mid-relaunch cancels the finally below,
      // so clear the starting state here — a stale `true` would
      // outrank a live frame (or stick forever on a disabled/no-entry
      // plugin, whose heal returns early) on the next open.
      setStartingPanel(false);
      setHealError(null);
      return;
    }
    // Same reset on open/plugin change, before any early return; the
    // heal below re-sets starting only when no frame is live.
    setStartingPanel(false);
    setHealError(null);
    if (pluginId === null || store === null) return;
    const rec = store.getInstalled(pluginId);
    if (rec === undefined || rec.status !== "enabled" || rec.manifest.entry === undefined) return;
    if (healAttempted.current === pluginId) return;
    healAttempted.current = pluginId;
    let cancelled = false;
    // Sweep 135: only show "Starting the panel…" when no frame is
    // live — setting it unconditionally unmounted the healthy
    // running frame (the starting branch outranks the session in
    // render), flashed the message, then remounted and reloaded
    // the frame on every open. The relaunch call itself stays
    // unconditional (stale-binding heal, sweep 134).
    if (getPluginWebview(pluginId) === undefined) setStartingPanel(true);
    const healPluginId = pluginId;
    store
      .relaunchPanelFrame(pluginId)
      .catch((err: unknown) => {
        if (!cancelled) {
          setHealError({ pluginId: healPluginId, message: err instanceof Error ? err.message : String(err) });
        }
      })
      .finally(() => {
        if (!cancelled) {
          setStartingPanel(false);
          setHealTick((tick) => tick + 1);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, pluginId, store]);
  const identity: PluginHostIdentity | null =
    pluginId !== null && record !== undefined
      ? { id: pluginId, networkHosts: record.manifest.networkHosts }
      : null;
  const router = usePluginHostRouter(identity);

  return (
    <Dialog
      open={open}
      onClose={closeSelector}
      dismissLabel="Close"
      title={record?.manifest.name ?? "Plugin panel"}
      description={record?.manifest.description}
      start={session && (
        <details className="max-w-[min(290px,100%)] text-small text-secondary">
          <summary className="w-fit cursor-pointer rounded-sm py-1.5 hover:text-primary">Plugin safety</summary>
          <div className="pt-1">
            <PluginIsolationNotice />
          </div>
        </details>
      )}
    >
      {loadError !== null ? (
        <p className="text-regular text-secondary">Could not load the plugin store: {loadError}</p>
      ) : store === null ? (
        <p className="text-regular text-secondary">Loading…</p>
      ) : record === undefined ? (
        <p className="text-regular text-secondary">This plugin is not installed.</p>
      ) : startingPanel ? (
        <p className="text-regular text-secondary">Starting the panel…</p>
      ) : session === undefined || router === null ? (
        <p className="text-regular text-secondary">
          {healError !== null && healError.pluginId === pluginId
            ? `Could not start the panel: ${healError.message}`
            : `“${record.manifest.name}” isn’t running right now — its panel starts when the plugin is enabled. Disable and re-enable it from the marketplace to start the panel.`}
        </p>
      ) : (
        <div className="h-[min(352px,60vh)]">
          <PluginIsolationWebview session={session} host={router} />
        </div>
      )}
    </Dialog>
  );
}
