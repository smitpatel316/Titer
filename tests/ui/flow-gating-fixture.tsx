import * as React from "react";
import { createRoot } from "react-dom/client";
import { setFlowEnabled } from "../../src/flow/feature-flag";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
import { SampleView } from "../../src/views/flow/sample-view";
import "../../src/styles.css";

setFlowEnabled(true);

function Fixture() {
  const { activeNode, loadProject } = useProjectStore();
  const { undo } = useProjectActions();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        sample: {
          id: "sample",
          type: "sample",
          name: "Flow fixture",
          parentId: null,
          flowSample: {
            sampleId: "sample",
            sourcePath: "synthetic.fcs",
            sourceKind: "fcs",
            name: "Flow fixture",
            eventCount: 3,
            parameters: [{ name: "CD4" }, { name: "CD8" }],
          },
        },
      },
      rootOrder: ["sample"],
      childOrder: { sample: [] },
      activeNodeId: "sample",
      filePath: null,
    });
  }, [loadProject]);
  return activeNode ? (
    <>
      <button onClick={undo}>Undo gate edit</button>
      <SampleView node={activeNode} />
    </>
  ) : null;
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Fixture />
  </ProjectProvider>,
);
