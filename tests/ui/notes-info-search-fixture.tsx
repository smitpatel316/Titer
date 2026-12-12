import * as React from "react";
import { createRoot } from "react-dom/client";
import { InfoSheetView } from "../../src/views/info/info-sheet-view";
import { ProjectSearch } from "../../src/components/project-search";
import { LayoutProvider } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { SearchProvider } from "../../src/store/use-search";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes, activeNode } = useProjectStore();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Control", "Treated"],
            rows: [
              ["S1", "10", "14"],
              ["S2", "12", "16"],
            ],
          },
        },
        i1: {
          id: "i1",
          type: "info",
          name: "Plate Protocol",
          parentId: null,
          info: {
            constants: [{ id: "c1", name: "Buffer", value: "PBS" }],
            notes: "Initial protocol",
            linkedTableId: "t1",
          },
        },
      },
      rootOrder: ["t1", "i1"],
      childOrder: { t1: [], i1: [] },
      activeNodeId: "i1",
      filePath: null,
    });
  }, [loadProject]);

  const infoJson = JSON.stringify(nodes.i1?.info ?? null);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex">
      <aside className="flex w-72 shrink-0 flex-col border-r border-separator pt-3">
        <ProjectSearch done={() => {}}>
          <div data-testid="outline-idle" className="px-3 text-small text-secondary">
            Outline items
          </div>
        </ProjectSearch>
      </aside>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-4 border-b border-separator px-3 py-1 text-small">
          <span>
            Active: <strong data-testid="active-node">{activeNode?.name ?? "none"}</strong>
          </span>
          <pre data-testid="info-json" className="hidden">
            {infoJson}
          </pre>
        </div>
        {activeNode?.type === "info" && <InfoSheetView node={activeNode} />}
        {activeNode?.type === "table" && (
          <div data-testid="table-placeholder" className="p-4 text-base">
            Table: {activeNode.name}
          </div>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <SearchProvider>
        <Harness />
      </SearchProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
