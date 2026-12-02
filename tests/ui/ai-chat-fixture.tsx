// The AI Chat browser UI smoke fixture (seq 462): mounts the real panel
// under the real providers, against a scripted local Ollama — no daemon,
// no download, no network. The mock streams a reply slowly on purpose,
// so the spec can Stop it mid-reply and assert the stopped marker.
import React from "react";
import { createRoot } from "react-dom/client";
import { AiChatPanel } from "../../src/components/ai-chat-panel";
import type { AiProviderId, HostedAiProviderId } from "../../src/lib/ai-providers";
import type { AiChatTransport, ChatEvents, ChatHandle, ChatMessage, HostedRestore, OllamaStatus } from "../../src/lib/ollama";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

class MockAiTransport implements AiChatTransport {
  async connectHosted(provider: HostedAiProviderId, apiKey: string): Promise<string[]> {
    if (apiKey !== "test-only-key") throw new Error("Invalid test key");
    return [provider === "openrouter" ? "openrouter/free" : `${provider}-text`];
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
      allowHosted: mode === "consent",
    };
  }

  async setHostedConsent(): Promise<void> {}

  async setHostedModel(): Promise<void> {}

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
  ): Promise<ChatHandle> {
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
      };
    }
    // Deliberately slow (and stopped by stop()), so the spec can Stop
    // the reply mid-stream even on a slow box.
    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => events.onChunk("Partial "), 200));
    timers.push(setTimeout(() => events.onChunk("more"), 1500));
    timers.push(setTimeout(() => events.onDone(), 3000));
    return {
      requestId: "smoke-1",
      stop: () => {
        for (const timer of timers) clearTimeout(timer);
        events.onCancelled();
      },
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
