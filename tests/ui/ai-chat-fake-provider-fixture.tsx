// Lane F remainder (docs/headless-e2e.md "Still open"): AI-chat provider
// round-trip with a fake provider. The existing ai-chat.spec.ts injects
// a MockAiTransport, which bypasses the production TauriAiTransport —
// the invoke shapes, snake_case mapping, and Channel chunk handling in
// src/native.ts had no browser E2E. Here the panel runs with the
// DEFAULT transport (production TauriAiTransport) over the mocked Tauri
// bridge, and this fixture plays the provider backend behind the
// bridge: ai_status / ai_list_models / ai_model_capabilities for the
// local Ollama verification, ai_connect_hosted / ai_restore_hosted /
// consent / model / disconnect for hosted, and ai_chat_start streaming
// chunks + tool events over the production Channel. The fake provider
// records every command it receives on window.__FAKE_PROVIDER__ so the
// spec can assert the exact round-trip (provider, model, messages,
// consent flag, stop/confirm answers) instead of only the rendered UI.
import { setTauriInvokeHandler, TAURI_MOCK_FALLTHROUGH } from "./tauri-internals-mock";
import React from "react";
import { createRoot } from "react-dom/client";
import { AiChatPanel } from "../../src/components/ai-chat-panel";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

interface FakeCall {
  command: string;
  args: Record<string, unknown>;
}

interface FakeProviderState {
  calls: FakeCall[];
  threads: unknown[];
}

declare global {
  interface Window {
    __FAKE_PROVIDER__: FakeProviderState;
  }
}

const state: FakeProviderState = { calls: [], threads: [] };
window.__FAKE_PROVIDER__ = state;

// One in-flight chat: its Channel sink plus timers, so ai_chat_stop /
// ai_chat_tool_confirm can answer the exact request the panel started.
let inFlight: {
  requestId: string;
  emit: (chunk: Record<string, unknown>) => void;
  timers: ReturnType<typeof setTimeout>[];
} | null = null;

function later(ms: number, fn: () => void) {
  if (!inFlight) return;
  inFlight.timers.push(setTimeout(fn, ms));
}

setTauriInvokeHandler((command, args) => {
  const record = (args ?? {}) as Record<string, unknown>;
  // Only the provider commands are faked here; everything else falls
  // through to the shared mock (dialogs, FS, bookkeeping).
  if (!command.startsWith("ai_")) return TAURI_MOCK_FALLTHROUGH;
  const { onEvent: _channel, ...logged } = record;
  state.calls.push({ command, args: logged });

  switch (command) {
    case "ai_status":
      return { version: "0.40.14", cloud_disabled: true, cloud_source: "none" };
    case "ai_list_models":
      // A cloud-backed tag rides along: verification must drop it, so
      // the model picker never offers a model that leaves the machine.
      return ["fake-llama:latest", "gemma4:cloud", "embed-only:latest"];
    case "ai_model_capabilities":
      return record.model === "embed-only:latest" ? ["embedding"] : ["completion", "tools"];
    case "ai_connect_hosted": {
      if (record.apiKey !== "test-only-key") throw new Error("provider rejected the key");
      return {
        models: ["fake-hosted-1", "fake-hosted-2"],
        endpoint: null,
        model: null,
        tools_models: ["fake-hosted-1"],
        persisted: true,
      };
    }
    case "ai_restore_hosted":
      return null;
    case "ai_set_hosted_consent":
    case "ai_set_hosted_model":
      return true;
    case "ai_legacy_keychain_cleanup_pending":
      return false;
    case "ai_disconnect_hosted":
      return undefined;
    case "ai_chat_list_threads":
      return state.threads;
    case "ai_chat_save_thread": {
      const thread = record.thread as { id: string };
      state.threads = [...state.threads.filter((t) => (t as { id: string }).id !== thread.id), thread];
      return true;
    }
    case "ai_chat_delete_thread":
      state.threads = state.threads.filter((t) => (t as { id: string }).id !== record.id);
      return true;
    case "ai_chat_start": {
      const channel = record.onEvent as { onmessage: (chunk: Record<string, unknown>) => void };
      inFlight = {
        requestId: String(record.requestId),
        emit: (chunk) => channel.onmessage({ done: false, cancelled: false, ...chunk }),
        timers: [],
      };
      const messages = record.messages as { role: string; content: string }[];
      const last = messages[messages.length - 1]?.content ?? "";
      if (last.includes("tool-confirm")) {
        later(150, () =>
          inFlight?.emit({
            tool_call: { id: "call-1", name: "titer_list_tables", summary: "List tables" },
            tool_confirm: {
              id: "call-1",
              name: "titer_list_tables",
              summary: "List tables",
              args: "{}",
              timeout_secs: 60,
            },
          }),
        );
        // Resolution waits for ai_chat_tool_confirm below.
      } else if (last.includes("slow-stream")) {
        // Stop test: the rest of the reply is far enough out that Stop
        // lands mid-stream even on a loaded box.
        later(150, () => inFlight?.emit({ content: "Fake provider " }));
        later(10000, () => inFlight?.emit({ content: "reply via slow stream." }));
        later(10250, () => inFlight?.emit({ done: true }));
      } else if (last.includes("provider-error")) {
        later(150, () => inFlight?.emit({ content: "Partial " }));
        later(350, () =>
          inFlight?.emit({ done: true, error: "The provider rejected the API key (401 Unauthorized)." }),
        );
      } else {
        later(150, () => inFlight?.emit({ content: "Fake provider " }));
        later(400, () => inFlight?.emit({ content: `reply via ${String(record.model)}.` }));
        later(650, () => inFlight?.emit({ done: true }));
      }
      return undefined;
    }
    case "ai_chat_stop": {
      if (inFlight && record.requestId === inFlight.requestId) {
        for (const timer of inFlight.timers) clearTimeout(timer);
        inFlight.emit({ done: true, cancelled: true });
        inFlight = null;
      }
      return undefined;
    }
    case "ai_chat_tool_confirm": {
      if (inFlight && record.requestId === inFlight.requestId) {
        const approved = record.approved === true;
        later(100, () => {
          inFlight?.emit({
            tool_result: {
              id: String(record.toolCallId),
              ok: approved,
              summary: approved ? "2 tables" : "Declined by you",
            },
          });
          inFlight?.emit({ content: approved ? "You have 2 tables." : "Okay, I won't run that." });
          inFlight?.emit({ done: true });
        });
      }
      return undefined;
    }
    default:
      return TAURI_MOCK_FALLTHROUGH;
  }
});

function FakeProviderEntryPoint() {
  const { loadProject } = useProjectStore();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Data 1",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated"],
            rows: [
              ["R1", "10", "14"],
              ["R2", "11", "15"],
            ],
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return <AiChatPanel />;
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    {/* No transport prop: the production TauriAiTransport is the point. */}
    <AiChatProvider>
      <FakeProviderEntryPoint />
    </AiChatProvider>
  </ProjectProvider>,
);
