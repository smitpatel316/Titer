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
import { flushSync } from "react-dom";
import { save, message } from "@tauri-apps/plugin-dialog";
import { createCsvImportSession } from "./host-import-csv";
import { createPanelConsentGate } from "./consent-gate";
import { dialogGate } from "../lib/dialog-gate";
import { Dialog } from "../ui/dialog";
import { operationContext } from "../services/context";
import { reviewTarget, snapshotHost, flowSummary } from "./workspace";
import { openPluginReview, openUrl, writeFile } from "../native";
import { availableTableName, useProjectActions, useProjectStore } from "../store/use-project-store";
import { executeJob, waitForRevision, type JobDeps } from "../store/mcp-dispatch";
import type { McpJob } from "../native";
import type { ProjectNode, TableData } from "../store/types";
import { seriesKeyOf } from "../lib/columns";
import { getMarketplaceStore } from "../marketplace/wiring";
import type { MarketplaceStore } from "../marketplace/store";
import { buildPluginHostRouterFor, type PluginHostDeps, type PluginHostIdentity } from "./plugin-host";
import { containsBidiOrControl, releaseForPluginChecked } from "../lib/release-source";
import { createInvokeFetchHopTransport } from "./host-fetch";
import type { PluginDispatchFn } from "./host-import";
import { checkPluginCommand } from "./ipc-guard";
import { PERMISSION_DESCRIPTIONS } from "./manifest";
import { getPluginWebview, resolveLiveDeclared, resolveLiveGrantedPermissions, type PluginHostHandler } from "./isolation";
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
  const pluginId = identity?.id;
  const hosts = identity?.networkHosts;
  const tabId = store.activeTabId;
  const panel = pluginId ? getPluginWebview(pluginId) : undefined;
  const lease = React.useMemo(() => ({ active: true, panel, tabId }), [panel, tabId]);
  React.useLayoutEffect(() => {
    lease.active = true;
    return () => { lease.active = false; };
  }, [lease]);
  const currentTab = React.useCallback(() => actions.getTabEntries().find(t => t.active)?.id ?? "", [actions]);
  const live = React.useCallback(() => !!panel && lease.active && currentTab() === tabId &&
    getPluginWebview(panel.pluginId) === panel && panel.status === "running", [panel, lease, currentTab, tabId]);
  const permitted = React.useCallback((command: string, args?: unknown) => !!panel && live() && checkPluginCommand({
    pluginId: panel.pluginId,
    // Match the host project ID used by the marketplace and the IPC guard.
    // live() separately checks the active tab, including two unsaved projects.
    boundProjectId: actions.get().filePath ?? "untitled",
    grantedPermissions: resolveLiveGrantedPermissions(panel),
    declaredPermissions: resolveLiveDeclared(panel),
  }, command, args).allowed, [panel, actions, live]);
  // One in-flight consent per panel (M6): concurrent duplicates share
  // one dialog, and permission/tab validity is rechecked inside the
  // dialog callback at present time — a request queued behind other
  // dialogs never presents after a tab switch or revoke.
  const consent = React.useMemo(() => createPanelConsentGate(
    <T,>(label: string, show: () => Promise<T>) => dialogGate.runDialog<T>(label, () => show()),
  ), []);
  const captureTable = React.useMemo(() => snapshotHost(actions.get, currentTab, () => permitted("titer.captureTable"),
    async (name, rows, columns, digestShort) => {
      const pluginName = panel?.pluginName ?? "This extension";
      if (containsBidiOrControl(pluginName) || containsBidiOrControl(name)) return false;
      const answer = await consent.run(
        `capture:${panel?.pluginId ?? pluginId ?? "panel"}:${tabId}:${name}:${rows}x${columns}:${digestShort}`,
        "pluginSnapshot",
        () => permitted("titer.captureTable"),
        "",
        () => message(
          `Give ${pluginName} a copy of “${name}” so it can work on that copy in its panel? ${rows} rows, ${columns} columns, including any exclusion marks, plus a fingerprint (${digestShort}…) of the table. Titer sends only this table's contents; the extension may use or send that copy onwards.`,
          { title: `Share table with ${pluginName}`, buttons: { ok: "Share", cancel: "Cancel" } }),
      );
      return answer === "Share" || answer === "Ok";
    }), [actions, currentTab, permitted, panel, consent, tabId, pluginId]);
  const csv = React.useMemo(() => pluginId ? createCsvImportSession({ id: pluginId, networkHosts: hosts }, {
    get: actions.get,
    title: () => actions.getTabEntries().find(tab => tab.active)?.title ?? "Untitled",
    confirm: async (project, name, source) => {
      const pluginName = panel?.pluginName ?? "This extension";
      if (containsBidiOrControl(pluginName) || containsBidiOrControl(project) || containsBidiOrControl(name)) return false;
      const table = availableTableName(actions.get(), name);
      const answer = await consent.run(
        `import:${panel?.pluginId ?? pluginId ?? "panel"}:${tabId}:${project}:${name}:${source.origin}:${source.labId}:${source.runId}:${source.packageId}:${source.version}:${source.csvSha256}`,
        "pluginImportCsv",
        () => permitted("titer.importCsv"),
        "",
        () => message(
          `Add “${table}” as a new table in “${project}”? ${pluginName} received this CSV from ${source.origin} (package ${source.packageId} v${source.version}, fingerprint ${source.csvSha256.slice(0, 12)}…). Existing tables will stay unchanged.`,
          { title: `Import CSV from ${pluginName}`, buttons: { ok: "Import", cancel: "Cancel" } }),
      );
      return answer === "Import" || answer === "Ok";
    },
    create: (expected, type, data, name, source) => {
      if (!permitted("titer.importCsv")) throw new Error("Import is no longer allowed.");
      let id = "";
      flushSync(() => { id = actions.createTableWithData(type, data, name, source, expected); });
      return id;
    },
  }) : null, [pluginId, hosts, actions, permitted, consent, tabId, panel]);
  React.useLayoutEffect(() => () => csv?.reset(), [csv]);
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

  const dispatch: PluginDispatchFn = async (action, args, releaseReference, releaseOperationId) => {
    const job: McpJob = {
      job_id: crypto.randomUUID(),
      // The frontend has no project UUID — identity is the file path, and
      // the id is only echoed in results, so the path is enough.
      project_id: getState().filePath ?? "untitled",
      action,
      args,
      status: "queued",
    };
    const command = action === "run-analysis" ? "titer.runAnalysis" :
      action === "create-analysis" ? "titer.createAnalysis" : "titer.importData";
    if (!permitted(command)) throw new Error("This extension no longer has permission.");
    const jobDeps: JobDeps = {
      context: operationContext("plugin", () => ({
        projectId: permitted(command) ? currentTab() : "", revision: getState().revision,
      }), job.job_id, action === "run-analysis" ? ["run-analysis"] :
        action === "create-analysis" ? ["write-analysis"] : ["create-table"]),
      releaseReference,
      releaseOperationId,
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
    const snapshot = getState();
    const { tableId, node, data } = resolveTable(() => snapshot, args.tableId);
    // Provenance crosses an async digest: recheck the live node and
    // the caller's permission on completion before serving it.
    const provenance = identity
      ? await releaseForPluginChecked(node, identity, () =>
          getState().nodes[tableId] === node && permitted("titer.readColumns"))
      : {};
    return {
      tableId,
      // A state token, not a project identity: it names this exact project
      // state snapshot and changes whenever the state is replaced (any
      // edit). Never cache it across edits — see docs/workspace-extensions.md.
      stateId: csv?.projectId(snapshot),
      tableName: node.name,
      ...provenance,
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
    const target = reviewTarget(pluginId ?? "", hosts ?? [], args.url);
    if (target) {
      const answer = await consent.run(
        `openLink:${panel?.pluginId ?? pluginId ?? "panel"}:${tabId}:${target.origin}:${target.reviewId}`,
        "pluginReview",
        () => permitted("titer.openLink"),
        "",
        () => message(
          `Open review ${target.reviewId} on ${target.origin} in your browser? You may need to sign in there.`,
          { title: "Open LabForge review", buttons: { ok: "Open", cancel: "Cancel" } }),
      );
      if (!permitted("titer.openLink") || (answer !== "Open" && answer !== "Ok")) throw new Error("Review cancelled.");
      await openPluginReview(target.origin, target.reviewId);
    } else await openUrl(args.url);
    return { ok: true };
  };

  if (identity === null) return null;
  const deps: PluginHostDeps = {
    captureTable,
    flowSummary: async () => {
      const state = getState();
      return flowSummary(state.activeNodeId ? state.nodes[state.activeNodeId] : undefined);
    },
    importCsv: csv?.handle,
    dispatch,
    readTable,
    readColumns,
    saveFile,
    openLink,
    // Med #31: WKWebView hides manual-redirect responses, so the fetch
    // broker's hops go through the Rust single-hop transport.
    fetchHopTransport: createInvokeFetchHopTransport(),
  };
  const router = buildPluginHostRouterFor(identity, deps);
  return async (command, args) => {
    if (!permitted(command, args)) throw new Error("The extension, permission or project changed. Reopen the panel.");
    return router(command, args);
  };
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
        <div className="h-[min(540px,60vh)]">
          <PluginIsolationWebview session={session} host={router} />
        </div>
      )}
    </Dialog>
  );
}

export function WorkspacePanel({ record }: { record: import("../marketplace/loader-port").PluginRecord }) {
  const { activeNodeId, nodes } = useProjectStore();
  const { id, networkHosts } = record.manifest;
  const session = getPluginWebview(id);
  const router = usePluginHostRouter(session ? { id, networkHosts } : null);
  if (!session || !router) return <p role="status">This extension is no longer running.</p>;
  return <>
    <div className="min-h-0 flex-1">
      <PluginIsolationWebview session={session} host={router}
        selection={record.grantedPermissions.includes("read-table") || record.grantedPermissions.includes("read-flow-summary")
          ? (activeNodeId && nodes[activeNodeId]) || null : undefined} />
    </div>
    <details className="border-t border-separator px-3 py-2 text-small text-secondary">
      <summary className="cursor-pointer">Permissions and safety</summary>
      <ul>{record.grantedPermissions.map(p => <li key={p}>{PERMISSION_DESCRIPTIONS[p]}</li>)}</ul>
      <PluginIsolationNotice />
    </details>
  </>;
}
