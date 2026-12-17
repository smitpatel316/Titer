import * as React from "react";
import { useProjectStore } from "../store/use-project-store";
import { Button } from "../ui/controls";
import { getMarketplaceStore } from "../marketplace/wiring";
import type { PluginRecord } from "../marketplace/loader-port";
import { getPluginWebview } from "./isolation";
import { tableDigest } from "../lib/release-source";
import type { ProjectNode } from "../store/types";

const Panel = React.lazy(() => import("./plugin-host-view").then((m) => ({ default: m.WorkspacePanel })));

export function workspaceRecords(installed: PluginRecord[], node?: ProjectNode) {
  return installed.filter(({ status, manifest }) => {
    if (status !== "enabled" || !manifest.entry) return false;
    switch (manifest.workspacePanel) {
      case "flow":
        return !!node?.flowSample;
      case "table":
        return node?.type === "table";
      case "project":
        return true;
      default:
        return false;
    }
  });
}

function ReleaseStatus({ node }: { node: ProjectNode }) {
  const [checked, set] = React.useState<{ node: ProjectNode; status: string }>();
  React.useEffect(() => {
    let current = true;
    if (node.data && node.tableType && node.releaseSource) {
      const digest = node.releaseSource.tableSha256;
      void tableDigest(node.tableType, node.data).then(
        (hash) => {
          if (current) set({ node, status: hash === digest ? "Unchanged" : "Edited locally" });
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
  const node = activeNodeId ? nodes[activeNodeId] : undefined;
  const marketOpen = selector?.kind === "marketplace";
  const [installed, setInstalled] = React.useState<PluginRecord[]>([]);
  const [opened, set] = React.useState<{ record: PluginRecord; tab: string }>();
  React.useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    void getMarketplaceStore().then(
      (store) => {
        if (!alive) return;
        const refresh = () => setInstalled(store.listInstalled());
        refresh();
        unsubscribe = store.subscribeInstalled(refresh);
      },
      () => {
        if (alive) setInstalled([]);
      },
    );
    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, [marketOpen]);
  const records = workspaceRecords(installed, node);
  const selected =
    opened && opened.tab === activeTabId && records.includes(opened.record) && selector?.kind !== "plugin-panel"
      ? opened.record
      : undefined;
  React.useEffect(() => {
    if (opened && !selected) set(undefined);
  }, [opened, selected]);
  const linked = records.find((r) => r.manifest.id === node?.releaseSource?.pluginId);
  const close = () => set(undefined);
  const open = (record: PluginRecord) => set({ record, tab: activeTabId });
  return {
    menuFor: (nodeId: string) => {
      const project = get();
      const target = project.nodes[nodeId];
      if (!target) return [];
      return workspaceRecords(installed, target).map((record) => ({
        text: "Open " + record.manifest.name.replace(/[\r\n&]/g, " ").slice(0, 64) + "…",
        action: () => {
          // Native menus can outlive a tab. Never select a recycled id.
          if (project !== get() || !getPluginWebview(record.manifest.id)) return;
          setActiveNode(nodeId);
          open(record);
        },
      }));
    },
    actions: records.length > 0 && (
      <div className="ml-auto flex min-w-0 items-center gap-2">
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
        className="flex w-[min(410px,41vw)] shrink-0 flex-col border-l border-separator bg-surface print:hidden max-[820px]:absolute max-[820px]:inset-y-0 max-[820px]:right-0 max-[820px]:z-20 max-[820px]:w-[min(410px,100vw)]"
      >
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-separator px-3">
          <strong className="min-w-0 flex-1 truncate text-regular">{selected.manifest.name}</strong>
          <span className="text-small text-secondary">v{selected.manifest.version}</span>
          <Button size="small" onClick={close} aria-label={"Close " + selected.manifest.name}>
            Close
          </Button>
        </div>
        <React.Suspense
          fallback={
            <p role="status" className="p-3">
              Starting extension…
            </p>
          }
        >
          {getPluginWebview(selected.manifest.id) ? (
            <Panel key={activeTabId + "/" + selected.manifest.id} record={selected} />
          ) : (
            <p className="p-3" role="alert">
              Open this extension in the marketplace to restore its panel.
            </p>
          )}
        </React.Suspense>
      </aside>
    ),
  };
}
