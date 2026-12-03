// The AI Chat panel inside its real host: WithInspector (SidePanel, right)
// beside a grid-like sheet — so layout pins can drag the panel's edge and
// measure the composer and the sheet against the panel, as in the app.
import React from "react";
import { createRoot } from "react-dom/client";
import { WithInspector } from "../../src/components/inspector";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import type { ProjectNode } from "../../src/store/types";
import { MockAiTransport } from "./ai-chat-fixture";
import "../../src/styles.css";

const transport = new MockAiTransport();

const SHEET_NODE = {
  id: "t1",
  type: "table",
  name: "Data 1",
  parentId: null,
} as unknown as ProjectNode;

function ShellEntryPoint() {
  const { loadProject } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: { id: "t1", type: "table", name: "Data 1", parentId: null },
        a1: {
          id: "a1",
          type: "analysis",
          name: "Compare two groups",
          parentId: "t1",
          analysisType: "compare-two-groups",
          cachedResult: {
            testType: "compare-two-groups",
            stats: [
              { label: "P value", value: 0.03, p: true },
              { label: "t", value: 2.45 },
            ],
            groups: [],
            notes: "",
            summary: "Group A scored higher than group B.",
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["a1"], a1: [] },
      activeNodeId: "a1",
      filePath: null,
    });
    setLayout({ inspector: true, panel: "ai-chat" });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }}>
      <WithInspector title="Data 1" tag="Column" node={SHEET_NODE}>
        {/* A grid-like sheet: a flex column holding an absolute scroller
            with wide content, the shape the real table grid takes. */}
        <div data-testid="sheet" className="relative flex min-h-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 overflow-hidden">
            <div data-testid="sheet-scroller" className="absolute inset-0 overflow-auto">
              <div style={{ width: 2000, height: 1200, background: "repeating-linear-gradient(90deg, #223 0 79px, #334 79px 80px)" }} />
            </div>
          </div>
        </div>
      </WithInspector>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <AiChatProvider transport={transport}>
        <ShellEntryPoint />
      </AiChatProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
