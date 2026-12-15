import type { AiProviderId, HostedAiProviderId } from "../../src/lib/ai-providers";
import type {
  AiChatTransport,
  ChatEvents,
  ChatHandle,
  ChatMessage,
  HostedConnect,
  HostedRestore,
  OllamaStatus,
} from "../../src/lib/ollama";
import type { AiChatThread } from "../../src/lib/ai-chat-threads";

export class MockAiTransport implements AiChatTransport {
  // One-shot: the first auth-failure probe errors, a retry of the same
  // turn succeeds — so a spec can drive error -> Retry -> reply.
  private authFailureSeen = false;
  async connectHosted(
    provider: HostedAiProviderId,
    apiKey: string,
    endpoint?: string,
    model?: string,
  ): Promise<HostedConnect> {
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
    if (
      _provider === "custom-openai" &&
      (endpoint !== "https://provider.example/v1/" || _model !== "acme-chat" || !allowHosted)
    ) {
      throw new Error("Wrong destination, model or consent for the custom chat request");
    }
    if (_messages.some((message) => message.content.includes("auth-failure")) && !this.authFailureSeen) {
      this.authFailureSeen = true;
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
    const timers: ReturnType<typeof setTimeout>[] = [];
    // A gated tool call: announce the call, then ask for confirmation
    // and wait for confirmTool (the spec's Run/Cancel press) before
    // resolving it. Mirrors the backend's confirm contract.
    if (_messages.some((message) => message.content.includes("tool-confirm"))) {
      timers.push(
        setTimeout(
          () =>
            events.onToolCall({
              id: "tool-1",
              name: "titer_list_sheets",
              summary: "List sheets in the project",
            }),
          200,
        ),
      );
      timers.push(
        setTimeout(
          () =>
            events.onToolConfirm({
              id: "tool-1",
              name: "titer_list_sheets",
              summary: "List sheets in the project",
              args: "{}",
              timeout_secs: 60,
            }),
          400,
        ),
      );
      return {
        requestId: "smoke-tool-confirm",
        stop: () => {
          for (const timer of timers) clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: (_toolCallId: string, approved: boolean) => {
          timers.push(
            setTimeout(() => {
              events.onToolResult({
                id: "tool-1",
                ok: approved,
                summary: approved ? "Listed 2 sheets" : "Declined by you",
              });
              events.onChunk(approved ? "Here are your sheets." : "Okay, I won't run that.");
              events.onDone();
            }, 150),
          );
        },
      };
    }
    // An ungated tool call that fails: the row must read as failed.
    if (_messages.some((message) => message.content.includes("tool-error"))) {
      timers.push(
        setTimeout(
          () =>
            events.onToolCall({
              id: "tool-err",
              name: "titer_table_summary",
              summary: "Summarize the first table",
            }),
          200,
        ),
      );
      timers.push(
        setTimeout(
          () => events.onToolResult({ id: "tool-err", ok: false, summary: "Table unavailable" }),
          600,
        ),
      );
      timers.push(setTimeout(() => events.onChunk("That didn't work."), 800));
      timers.push(setTimeout(() => events.onDone(), 1000));
      return {
        requestId: "smoke-tool-error",
        stop: () => {
          for (const timer of timers) clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: () => {},
      };
    }
    if (new URLSearchParams(window.location.search).get("reply") === "long") {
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
    if (new URLSearchParams(window.location.search).get("reply") === "tools-gap") {
      // Seq 752: tool calls finish, then a long generation gap, then
      // a final reply long enough to land below the fold. The panel
      // must show a generating indicator during the gap and scroll
      // the final text into view on completion.
      timers.push(
        setTimeout(() => {
          events.onToolCall({ id: "c1", name: "titer_list_tables", summary: "List tables" });
          events.onToolResult({ id: "c1", ok: true, summary: "2 tables" });
          events.onToolCall({ id: "c2", name: "titer_table_summary", summary: "Summarize t-viab" });
          events.onToolResult({ id: "c2", ok: true, summary: "48 rows" });
        }, 200),
      );
      const paragraphs = Array.from(
        { length: 12 },
        (_, index) =>
          `Paragraph ${index + 1}: the viability table has 48 rows across six doses, and the response rises steadily before it plateaus at the highest concentration tested in this run.`,
      );
      timers.push(setTimeout(() => events.onChunk(paragraphs.join("\n\n")), 2500));
      timers.push(setTimeout(() => events.onChunk("\n\nWhich table should I use, t-viab or t-panc?"), 2900));
      timers.push(setTimeout(() => events.onDone(), 3100));
      return {
        requestId: "smoke-tools-gap",
        stop: () => {
          for (const timer of timers) clearTimeout(timer);
          events.onCancelled();
        },
        confirmTool: () => {},
      };
    }
    if (new URLSearchParams(window.location.search).get("reply") === "markdown") {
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
    if (new URLSearchParams(window.location.search).get("reply") === "tools") {
      // Seq 763: one done call with raw JSON detail + one error call,
      // then the assistant text — rows collapse to plain labels, the
      // JSON hides behind expand, the error stays visible.
      timers.push(
        setTimeout(() => {
          events.onToolCall({ id: "call-1", name: "titer_read_graph", summary: "Read g-viab graph" });
          events.onToolResult({
            id: "call-1",
            ok: true,
            summary: "Done",
            detail: '{"id":"g-viab","graph_type":"xy-scatter","options":{"title":"Viability"}}',
          });
          events.onToolCall({ id: "call-2", name: "titer_read_graph", summary: "Read g-missing graph" });
          events.onToolResult({
            id: "call-2",
            ok: false,
            summary: "Failed: no such graph",
            detail: "no such graph: g-missing",
          });
        }, 200),
      );
      timers.push(setTimeout(() => events.onChunk("The viability graph is an XY scatter."), 400));
      timers.push(setTimeout(() => events.onDone(), 600));
      return {
        requestId: "smoke-tools",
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
