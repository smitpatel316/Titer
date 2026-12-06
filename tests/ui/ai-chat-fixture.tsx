// The AI Chat browser UI smoke fixture (seq 462): mounts the real panel
// under the real providers, against a scripted local Ollama — no daemon,
// no download, no network. The mock streams a reply slowly on purpose,
// so the spec can Stop it mid-reply and assert the stopped marker.
import React from "react";
import { createRoot } from "react-dom/client";
import { AiChatPanel } from "../../src/components/ai-chat-panel";
import type { AiProviderId, HostedAiProviderId } from "../../src/lib/ai-providers";
import type { AiChatTransport, ChatEvents, ChatHandle, ChatMessage, HostedConnect, HostedRestore, OllamaStatus } from "../../src/lib/ollama";
import type { AiChatThread } from "../../src/lib/ai-chat-threads";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

export class MockAiTransport implements AiChatTransport {
  async connectHosted(provider: HostedAiProviderId, apiKey: string, endpoint?: string, model?: string): Promise<HostedConnect> {
    if (apiKey !== "test-only-key") throw new Error("Invalid test key");
    if (provider === "custom-openai") {
      if (endpoint !== "https://provider.example/v1" || model !== "acme-chat") throw new Error("Wrong connection");
      return { models: [model], endpoint: endpoint + "/", model, toolsModels: null };
    }
    const models = provider === "openrouter" ? ["openrouter/free", "fixture/paid-text"] : [`${provider}-text`];
    return {
      models,
      endpoint: null,
      model: null,
      toolsModels: provider === "openrouter" ? ["openrouter/free"] : null,
    };
  }

  async disconnectHosted(): Promise<void> {}

  // 2.0.18 persist: `?restore=consent` / `?restore=noconsent` pretends
  // an earlier session stored an OpenRouter connection — the key itself
  // never appears anywhere in the fixture, mirroring the backend,
  // which restores provider, models, model and consent but never
  // returns the key.
  async restoreHosted(): Promise<HostedRestore | null> {
    const mode = new URLSearchParams(window.location.search).get("restore");
    if (mode !== "consent" && mode !== "noconsent") return null;
    return {
      provider: "openrouter",
      models: ["openrouter/free"],
      model: "openrouter/free",
      endpoint: null,
      allowHosted: mode === "consent",
      toolsModels: ["openrouter/free"],
    };
  }

  async setHostedConsent(): Promise<void> {}

  async setHostedModel(): Promise<void> {}

  // History: the browser smoke has no durable store, so threads are
  // empty — the panel still renders its Conversations list (empty)
  // and the thread actions are no-ops. Real persistence is covered
  // by the checks.ts pins and the Mac GUI proof.
  async listThreads(): Promise<AiChatThread[]> {
    return [];
  }

  async saveThread(): Promise<boolean> {
    return true;
  }

  async deleteThread(): Promise<boolean> {
    return true;
  }

  async status(): Promise<OllamaStatus> {
    return { version: "0.40.14", cloudDisabled: true, cloudSource: "none" };
  }

  async tags(): Promise<string[]> {
    return ["llama3.2:latest", "mistral:7b"];
  }

  async show(): Promise<string[]> {
    return ["completion"];
  }

  async chat(
    _provider: AiProviderId,
    _model: string,
    _messages: ChatMessage[],
    events: ChatEvents,
    allowHosted?: boolean,
    endpoint?: string,
  ): Promise<ChatHandle> {
    if (_provider === "custom-openai" && (endpoint !== "https://provider.example/v1/" || _model !== "acme-chat" || !allowHosted)) {
      throw new Error("Wrong destination, model or consent for the custom chat request");
    }
    // Regression probe (seq 2018): a message asking for the auth failure
    // surfaces the provider's auth error instead of a generic line.
    if (_messages.some((message) => message.content.includes("auth-failure"))) {
      const timer = setTimeout(
        () => events.onError("The provider rejected the API key (401 Unauthorized). Check the key and reconnect."),
        200,
      );
      return {
        requestId: "smoke-auth-failure",
        stop: () => {
          clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: () => {},
      };
    }
    // Deliberately slow (and stopped by stop()), so the spec can Stop
    // the reply mid-stream even on a slow box.
    const timers: ReturnType<typeof setTimeout>[] = [];
    if (new URLSearchParams(window.location.search).get("reply") === "long") {
      // A long tools-catalog reply (the shape the assistant sends when
      // asked what it can do): headings + lists, ~1500px tall at a
      // 336px panel width — long enough that the message list must scroll
      // inside the viewport, and the composer must stay pinned above the
      // status bar. Used by the AppShell layout pin.
      const chunks = [
        "Here is what I can do in this project.\n\n### Project & Workspace Discovery\n\n- titer_cloud_metadata: project title, owner, and save state\n- titer_list_sheets: every table, graph, and analysis in the project\n- titer_open_sheet: jump to a sheet by name\n- titer_search_sheets: find a sheet by a word in its title\n\n### Table & Data Inspection\n\n- titer_table_summary: row and column counts, column types\n- titer_table_preview: the first rows of a table\n- titer_column_stats: mean, median, and spread for a column\n- titer_find_value: locate a value anywhere in a table\n\n### Analysis Operations\n\n- titer_run_analysis: run a t-test, ANOVA, or regression\n- titer_analysis_result: read back the result of an analysis\n- titer_fit_curve: fit a dose-response curve to XY data\n- titer_compare_groups: compare two or more groups\n\n### Graph & Figure Inspection\n\n- titer_graph_list: every graph in the project\n- titer_graph_data: the plotted points behind a graph\n- titer_export_graph: save a graph as an image\n\n### Flow Cytometry (FlowJo module, opt-in)\n\n- titer_flow_samples: list the samples in a FlowJo workspace\n- titer_flow_gates: the gates applied to a sample\n\n### Utilities & Diagnostics\n\n- titer_version: the Titer version and build\n- titer_health: whether the local engine is responding\n\nAsk me to run any of these, or tell me what you want to find out.",
      ];
      chunks.forEach((chunk, index) => {
        timers.push(setTimeout(() => events.onChunk(chunk), 200 + index * 400));
      });
      timers.push(setTimeout(() => events.onDone(), 200 + chunks.length * 400));
      return {
        requestId: "smoke-long",
        stop: () => {
          for (const timer of timers) clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: () => {},
      };
    }
    if (new URLSearchParams(window.location.search).get("reply") === "markdown") {
      // A markdown reply streamed in chunks that split mid-math and
      // mid-display-math, so the spec can check streaming never breaks
      // rendering or crashes on unclosed delimiters.
      const chunks = [
        "### Answer\n\nThe median is **24**.\n\n- first\n- second\n\n`code` and $x = ",
        "2$\n\n$$\n\\text{Position} = ",
        "7\n$$\n",
      ];
      chunks.forEach((chunk, index) => {
        timers.push(setTimeout(() => events.onChunk(chunk), 200 + index * 400));
      });
      timers.push(setTimeout(() => events.onDone(), 200 + chunks.length * 400));
      return {
        requestId: "smoke-markdown",
        stop: () => {
          for (const timer of timers) clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: () => {},
      };
    }
    timers.push(setTimeout(() => events.onChunk("Partial "), 200));
    timers.push(setTimeout(() => events.onChunk("more"), 1500));
    timers.push(setTimeout(() => events.onDone(), 3000));
    return {
      requestId: "smoke-1",
      stop: () => {
        for (const timer of timers) clearTimeout(timer);
        events.onCancelled();
      },
      confirmTool: () => {},
    };
  }
}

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
