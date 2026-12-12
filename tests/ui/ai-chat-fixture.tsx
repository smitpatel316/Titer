// The AI Chat browser UI smoke fixture (seq 462): mounts the real panel
// under the real providers, against a scripted local Ollama — no daemon,
// no download, no network. The mock streams a reply slowly on purpose,
// so the spec can Stop it mid-reply and assert the stopped marker.
import React from "react";
import { createRoot } from "react-dom/client";
import { AiChatPanel } from "../../src/components/ai-chat-panel";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { MockAiTransport } from "./mock-ai-transport";
import "../../src/styles.css";

export { MockAiTransport } from "./mock-ai-transport";

const transport = new MockAiTransport();

function AiChatEntryPoint() {
  const { loadProject } = useProjectStore();
  // A project with one analysis result, so the panel offers the
  // result-summary attachment. Loaded once, on mount.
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
  }, [loadProject]);

  return <AiChatPanel />;
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <AiChatProvider transport={transport}>
      <AiChatEntryPoint />
    </AiChatProvider>
  </ProjectProvider>,
);
