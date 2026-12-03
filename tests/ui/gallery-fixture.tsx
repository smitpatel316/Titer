import * as React from "react";
import { createRoot } from "react-dom/client";
import { GalleryView } from "../../src/components/gallery-view";
import { LayoutProvider } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Fixture() {
  const { loadProject, nodes } = useProjectStore();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        table: {
          id: "table",
          name: "Dose",
          type: "table",
          tableType: "xy",
          parentId: null,
          data: {
            columns: ["Title", "X", "Y"],
            rows: [
              ["", "1", "2"],
              ["", "2", "4"],
            ],
          },
        },
        one: { id: "one", name: "Graph one", type: "graph", graphType: "xy-scatter", parentId: "table" },
        two: { id: "two", name: "Graph two", type: "graph", graphType: "xy-scatter", parentId: "table" },
      },
      rootOrder: ["table"],
      childOrder: { table: ["one", "two"] },
      activeNodeId: "table",
      filePath: null,
    });
  }, [loadProject]);
  return (
    <>
      <output hidden data-testid="gallery-state">
        {JSON.stringify(nodes)}
      </output>
      <GalleryView />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <Fixture />
    </LayoutProvider>
  </ProjectProvider>,
);
