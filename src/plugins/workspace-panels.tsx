import * as React from "react";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { dockSelection, incompatiblePanels, menuCapture, menuCaptureLive, workspaceRecords, type DockOpen } from "./workspace";
export { workspaceRecords };
import { XIcon } from "@phosphor-icons/react";
import { Button, IconButton } from "../ui/controls";
import { getMarketplaceStore } from "../marketplace/wiring";
import type { PluginRecord } from "../marketplace/loader-port";
import { getPluginWebview, type PluginWebviewSession } from "./isolation";
import { tableMatchesDigest } from "../lib/release-source";
import type { ProjectNode } from "../store/types";

const Panel = React.lazy(() => import("./plugin-host-view").then((m) => ({ default: m.WorkspacePanel })));

// Opening a dock follows the marketplace's launch checks even when a
// previous project already launched the extension. Never mount a stale frame.
function BoundPanel({ record }: { record: PluginRecord }) {
  const [session, setSession] = React.useState<PluginWebviewSession | null>();
  // Keyed by plugin id + version, not record identity: an installed-list
  // refresh (marketplace open, unrelated lifecycle change) replaces the
  // record object and must not tear down the live frame.
  const pluginId = record.manifest.id;
  const pluginVersion = record.manifest.version;
  React.useEffect(() => {
    let active = true;
    void getMarketplaceStore()
      .then(store => active ? store.relaunchPanelFrame(pluginId) : null)
      .then(result => {
        if (active) setSession(result && "session" in result ? result.session : null);
      }, () => {
        if (active) setSession(null);
      });
    return () => { active = false; };
  }, [pluginId, pluginVersion]);
  if (session === undefined) return <p className="p-3" role="status">Starting extension…</p>;
  if (!session || session !== getPluginWebview(record.manifest.id)) {
    return <p className="p-3" role="alert">Could not start this extension. Check it in the marketplace.</p>;
  }
  return <Panel record={record} />;
}


function ReleaseStatus({ node }: { node: ProjectNode }) {
  const [checked, set] = React.useState<{ node: ProjectNode; status: string }>();
  React.useEffect(() => {
    let current = true;
    if (node.data && node.tableType && node.releaseSource) {
      const digest = node.releaseSource.tableSha256;
      void tableMatchesDigest(node.tableType, node.data, digest).then(
        (matches) => {
          if (current) set({ node, status: matches ? "Unchanged" : "Edited locally" });
        },
        () => {
          if (current) set({ node, status: "Unverified" });
        },
      );
    }
    return () => {
      current = false;
    };
  }, [node]);
  return (
    <span
      className="truncate text-small text-secondary"
      title="Local comparison with the imported table. Check the server for current approval."
    >
      v{node.releaseSource?.version} · {checked?.node === node ? checked.status : "Checking…"}
    </span>
  );
}

export function useWorkspacePanels() {
  const { activeTabId, activeNodeId, nodes, selector, get, setActiveNode } = useProjectStore();
  const actions = useProjectActions();
  const currentTabId = () => actions.getTabEntries().find((t) => t.active)?.id ?? "";
  const node = activeNodeId ? nodes[activeNodeId] : undefined;
  const marketOpen = selector?.kind === "marketplace";
  const [installed, setInstalled] = React.useState<PluginRecord[]>([]);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [opened, set] = React.useState<DockOpen>();
  const [menuError, setMenuError] = React.useState<string | null>(null);
  React.useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    void getMarketplaceStore().then(
      (store) => {
        if (!alive) return;
        setLoadError(null);
        const refresh = () => setInstalled(store.listInstalled());
        refresh();
        unsubscribe = store.subscribeInstalled(refresh);
      },
      (err: unknown) => {
        if (alive) {
          setInstalled([]);
          setLoadError(err instanceof Error ? err.message : String(err));
        }
      },
    );
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [marketOpen]);
  const records = workspaceRecords(installed, node, nodes);
  const incompatible = incompatiblePanels(installed, node, nodes);
  const live = dockSelection(opened, records, activeTabId);
  const selected = live && selector?.kind !== "plugin-panel" ? live : undefined;
  React.useEffect(() => {
    // Only a genuinely gone dock (tab switch, disable, uninstall)
    // clears the open state. A selector opening over it — marketplace
    // or the plugin's own dialog — hides it at most; closing the
    // selector brings the same dock back (M9).
    if (opened && !live) set(undefined);
  }, [opened, live]);
  const linked = records.find((r) => r.manifest.id === node?.releaseSource?.pluginId);
  const close = () => set(undefined);
  const open = (record: PluginRecord) => set({ pluginId: record.manifest.id, tab: activeTabId });
  return {
    menuFor: (nodeId: string) => {
      const target = get().nodes[nodeId];
      if (!target) return [];
      return workspaceRecords(installed, target).map((record) => {
        const capture = menuCapture(activeTabId, nodeId, record);
        return {
          text: "Open " + record.manifest.name.replace(/[\r\n&]/g, " ").slice(0, 64) + "…",
          action: () => {
            void (async () => {
              // Native menus can outlive their tab, node and frame.
              // Revalidate the capture live, relaunch the frame
              // through the store's checks, then revalidate again
              // across the await before opening the dock. Every
              // failure surfaces in the toolbar — a menu item that
              // silently does nothing reads as a broken app (M9).
              const fail = (why: string) => setMenuError(
                `Could not open ${record.manifest.name}: ${why}`);
              if (!menuCaptureLive(capture, currentTabId(), get().nodes[nodeId])) {
                return fail("the project changed while the menu was open.");
              }
              const store = await getMarketplaceStore().catch(() => null);
              if (!store) return fail("extensions are unavailable.");
              const stillLive = () =>
                menuCaptureLive(capture, currentTabId(), get().nodes[nodeId],
                  workspaceRecords(store.listInstalled(), get().nodes[nodeId], get().nodes));
              if (!stillLive()) return fail("the extension is no longer available for this sheet.");
              const launched = await store.relaunchPanelFrame(capture.pluginId).catch(() => null);
              if (!launched || !("session" in launched)) {
                return fail("it could not start. Check it in the marketplace.");
              }
              if (!stillLive()) return fail("the project changed while it was starting.");
              setMenuError(null);
              setActiveNode(nodeId);
              set({ pluginId: capture.pluginId, tab: capture.tab });
            })();
          },
        };
      });
    },
    actions: menuError ? (
      <p role="alert" className="ml-auto min-w-0 truncate text-small" title={menuError}>
        {menuError}
      </p>
    ) : loadError ? (
      <p role="alert" className="ml-auto min-w-0 truncate text-small" title={loadError}>
        Extensions unavailable — {loadError}
      </p>
    ) : incompatible.length > 0 && records.length === 0 ? (
      <p
        role="alert"
        className="ml-auto min-w-0 truncate text-small"
        title={incompatible[0].incompatibility ?? incompatible[0].manifest.name}
      >
        {incompatible[0].incompatibility ?? `${incompatible[0].manifest.name} cannot run on this Titer.`}
      </p>
    ) : records.length > 0 && (
      <div className="ml-auto flex min-w-0 items-center gap-2">
        {incompatible.length > 0 && (
          <p
            role="alert"
            className="min-w-0 truncate text-small"
            title={incompatible[0].incompatibility ?? incompatible[0].manifest.name}
          >
            {incompatible[0].incompatibility ?? `${incompatible[0].manifest.name} cannot run on this Titer.`}
          </p>
        )}
        {linked && node && <ReleaseStatus node={node} />}
        {records.length === 1 ? (
          <Button
            aria-pressed={!!selected}
            className="min-w-0"
            title={linked ? "Inspect the source and compare releases" : "Open extension beside this project"}
            onClick={() => (selected ? close() : open(records[0]))}
          >
            <span className="truncate">{records[0].manifest.name}</span>
          </Button>
        ) : (
          <select
            aria-label="Workspace extension"
            className="min-w-0 max-w-48 rounded-md bg-control px-2 py-1 text-regular"
            value={selected?.manifest.id ?? ""}
            onChange={(event) => {
              const record = records.find((r) => r.manifest.id === event.target.value);
              if (record) open(record);
              else close();
            }}
          >
            <option value="">Extensions</option>
            {records.map((r) => (
              <option key={r.manifest.id} value={r.manifest.id}>
                {r.manifest.name}
              </option>
            ))}
          </select>
        )}
      </div>
    ),
    dock: selected && (
      <aside
        aria-label={selected.manifest.name}
        className="flex w-[min(360px,41vw)] shrink-0 flex-col border-l border-separator print:hidden max-[820px]:absolute max-[820px]:inset-y-0 max-[820px]:right-0 max-[820px]:z-20 max-[820px]:w-[min(360px,100vw)] max-[820px]:bg-surface"
      >
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-separator bg-control pr-1.5 pl-3">
          <h2 className="min-w-0 truncate text-strong">{selected.manifest.name}</h2>
          <span className="shrink-0 text-small text-secondary">v{selected.manifest.version}</span>
          <IconButton className="ml-auto shrink-0" onClick={close} aria-label={"Close " + selected.manifest.name}>
            <XIcon aria-hidden />
          </IconButton>
        </div>
        <React.Suspense
          fallback={
            <p role="status" className="p-3">
              Starting extension…
            </p>
          }
        >
          <BoundPanel key={activeTabId + "/" + selected.manifest.id} record={selected} />
        </React.Suspense>
      </aside>
    ),
  };
}
