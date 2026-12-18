// Verification fixture for seq 952 (committed with tests/ui/seq952-richtext.spec.ts).
// Mounts the real GraphView over a small column table (mocked Tauri bridge,
// headless). `?pie=1` seeds a pie graph instead of the individual-values
// graph, for the pie leg. The drawings probe line renders the graph's live
// `options.drawings` JSON (the save payload), and the reopen button runs
// the real serialize → parse → loadProject cycle, so the spec's
// create/edit/save/reopen path is the public one throughout.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { parseProjectText, serializeProjectFile } from "../../src/lib/project-file";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  return Promise.resolve(undefined);
});

const PIE = new URLSearchParams(location.search).get("pie") === "1";

function Harness() {
  const store = useProjectStore();
  const { nodes, loadProject } = store;
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);
  const saved = React.useRef<string>("");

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
            columns: ["Title", "A", "B"],
            rows: [
              ["R1", "10", "5"],
              ["R2", "20", "15"],
              ["R3", "12", "16"],
            ],
          },
        },
        g1: PIE
          ? { id: "g1", type: "graph", name: "Shares", graphType: "pie", parentId: "t1" }
          : { id: "g1", type: "graph", name: "Group Comparison", graphType: "individual", parentId: "t1" },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"], g1: [] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [loadProject, setLayout]);

  const drawings = nodes.g1?.graphOptions?.drawings ?? [];
  const reopen = () => {
    saved.current = serializeProjectFile({
      nodes: store.nodes,
      rootOrder: store.rootOrder,
      childOrder: store.childOrder,
      activeNodeId: store.activeNodeId,
    });
    const parsed = parseProjectText(saved.current);
    if ("error" in parsed) {
      const el = document.getElementById("seq952-reopen-error");
      if (el) el.textContent = parsed.error;
      return;
    }
    loadProject({ ...parsed.project, filePath: null });
  };

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div data-testid="seq952-drawings" style={{ flexShrink: 0, padding: "4px 8px" }}>
        {JSON.stringify(drawings)}
      </div>
      <button type="button" onClick={reopen} style={{ flexShrink: 0, padding: "4px 8px", textAlign: "left" }}>
        Save and reopen project
      </button>
      <div id="seq952-reopen-error" style={{ flexShrink: 0, padding: "0 8px", color: "red" }} />
      <div className="min-h-0 flex-1">{nodes.g1 && <GraphView node={nodes.g1} />}</div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <Harness />
    </LayoutProvider>
  </ProjectProvider>,
);
