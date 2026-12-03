// The AI Chat panel inside the app's real height chain — AppShell's
// flex column (row + status bar) holding main (TabBar + save strip +
// Workspace/WithInspector), so a layout pin can catch the panel growing
// past the window when a long reply arrives. The plain shell fixture
// (ai-chat-shell-fixture) mounts WithInspector straight under the
// viewport, where there is no TabBar/save strip for `h-full` to
// over-claim — it cannot show this bug.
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

function AppShellEntryPoint() {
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
    <div style={{ width: "100vw", height: "100vh" }} className="flex h-full flex-col">
      {/* AppShell's middle row: sidebar + main. */}
      <div className="flex min-h-0 flex-1">
        <div data-testid="sidebar" style={{ width: 237 }} className="shrink-0 border-r border-separator" />
        <main data-testid="main" className="flex min-w-0 flex-1 flex-col">
          {/* The tab bar (36px) and the save strip (40px): the two rows
              above the workspace that WithInspector's `h-full` must not
              count. */}
          <div data-testid="tabbar" className="flex h-9 shrink-0 items-center px-3">
            <span className="text-regular">Data 1</span>
          </div>
          <div data-testid="savestrip" className="flex h-10 shrink-0 items-center gap-2 border-b border-separator px-3">
            <span className="text-regular">Save</span>
          </div>
          <WithInspector title="Data 1" tag="Column" node={SHEET_NODE}>
            {/* A grid-like sheet: a flex column holding an absolute
                scroller with wide content, the shape the real table
                grid takes. */}
            <div data-testid="sheet" className="relative flex min-h-0 flex-1 flex-col">
              <div className="relative min-h-0 flex-1 overflow-hidden">
                <div data-testid="sheet-scroller" className="absolute inset-0 overflow-auto">
                  <div style={{ width: 2000, height: 1200, background: "repeating-linear-gradient(90deg, #223 0 79px, #334 79px 80px)" }} />
                </div>
              </div>
            </div>
          </WithInspector>
        </main>
      </div>
      {/* The status bar (28px): the panel and the composer must end above it. */}
      <div data-testid="statusbar" className="flex h-7 shrink-0 items-center border-t border-separator px-3">
        <span className="text-small text-secondary">Table — Data 1</span>
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <AiChatProvider transport={transport}>
        <AppShellEntryPoint />
      </AiChatProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
