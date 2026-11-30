// The read-only AI Chat panel (Plane seq 462): a dockable right-side
// panel chatting with a locally installed Ollama model. Text only — no
// remote images, no executable output, no tools, no file uploads, no
// web access. The conversation lives in memory for this project window
// only; Clear, a project change, and app exit discard it.
//
// The thread and composer are rendered by assistant-ui
// (@assistant-ui/react, MIT) over the session as an external store —
// the library draws the conversation, Titer's session stays the source
// of truth and the Rust backend (genai behind a local-only gate) is the
// transport. The header, the attachment UI, the destination line and
// the Clear button are Titer's own, styled with Titer's classes.
//
// Before Send, the panel shows exactly where the message goes (Ollama
// on this computer), which model, and whether a result snapshot is
// included. The one optional attachment is a read-only snapshot of the
// active analysis result summary: the user previews the exact text and
// includes it explicitly — nothing is attached implicitly. Model output
// is untrusted advice, marked as such under every assistant reply.

import React from "react";
import {
  AssistantRuntimeProvider,
  bindExternalStoreMessage,
  ComposerPrimitive,
  getExternalStoreMessages,
  MessagePrimitive,
  ThreadPrimitive,
  useExternalStoreRuntime,
} from "@assistant-ui/react";
import { ChatCircleIcon, PaperPlaneTiltIcon, StopIcon, TrashIcon } from "@phosphor-icons/react";
import { Button } from "../ui/controls";
import { buildResultSnapshot, type ResultSnapshot } from "../lib/ai-chat-snapshot";
import { OLLAMA_MIN_VERSION } from "../lib/ollama";
import type { AiChatMessage } from "../lib/ai-chat-session";
import { openLink } from "../native";
import { useAiChat } from "../store/use-ai-chat";
import { useProjectStore } from "../store/use-project-store";

export function AiChatPanel() {
  const chat = useAiChat();
  const { activeNode } = useProjectStore();
  const [preview, setPreview] = React.useState<ResultSnapshot | null>(null);

  // A preview belongs to the analysis it was built from; switching
  // sheets drops it rather than letting it stand for another result.
  React.useEffect(() => {
    setPreview(null);
  }, [activeNode?.id]);

  const snapshot = activeNode ? buildResultSnapshot(activeNode) : null;

  // assistant-ui renders the thread and composer; the session is the
  // store. `convertMessage` binds the session's message object to the
  // converted one, so the message components can read session-only
  // state (the stopped flag) back out of it.
  const runtime = useExternalStoreRuntime<AiChatMessage>({
    messages: chat.messages,
    isRunning: chat.pending,
    isSendDisabled: !(chat.connection === "local" && chat.selectedModel !== null),
    onNew: async (message) => {
      const text = message.content
        .filter((part): part is { readonly type: "text"; readonly text: string } => part.type === "text")
        .map((part) => part.text)
        .join("");
      if (text.trim() === "") return;
      await chat.send(text);
    },
    onCancel: async () => {
      chat.stop();
    },
    convertMessage: (message) => {
      const converted = { role: message.role, content: message.content };
      bindExternalStoreMessage(converted, message);
      return converted;
    },
  });

  return (
    <div className="flex h-full flex-col" aria-label="AI Chat">
      <div className="flex flex-col gap-2 border-b border-default px-3 py-2">
        <div className="flex items-center gap-2">
          <ChatCircleIcon className="size-4 shrink-0 text-secondary" />
          <span className="text-strong">AI Chat</span>
          <span className="text-small text-secondary">{connectionLabel(chat.connection, chat.version)}</span>
        </div>
        {chat.connection === "idle" && (
          <p className="text-small text-secondary">
            Chats with a model running on this computer (Ollama). Nothing is sent anywhere until you connect.
          </p>
        )}
        {chat.connection === "checking" && <p className="text-small text-secondary">Checking local Ollama…</p>}
        {chat.connection === "unavailable" && (
          <p className="text-small text-secondary">
            Ollama isn&apos;t running on this computer. <SetupLink /> then try again.
          </p>
        )}
        {chat.connection === "cloud-enabled" && (
          <p className="text-small text-secondary">
            Ollama&apos;s cloud features are on, so this chat stays blocked. Turn them off — <SetupLink /> — restart
            Ollama, then connect again.
          </p>
        )}
        {chat.connection === "unsupported-version" && (
          <p className="text-small text-secondary">
            This Ollama is too old (needs {OLLAMA_MIN_VERSION} or newer). Update it — <SetupLink /> — then connect
            again.
          </p>
        )}
        <div className="flex items-center gap-2">
          {chat.connection === "local" ? (
            <label className="flex min-w-0 flex-1 items-center gap-2">
              <span className="shrink-0 text-small text-secondary">Model</span>
              <select
                aria-label="Model"
                className="min-w-0 flex-1 rounded-md border border-default bg-control px-2 py-1 text-regular outline-none"
                value={chat.selectedModel ?? ""}
                onChange={(e) => chat.selectModel(e.target.value === "" ? null : e.target.value)}
              >
                <option value="">Choose a model…</option>
                {chat.models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <Button variant="default" disabled={chat.connection === "checking"} onClick={() => void chat.connect()}>
              {chat.connection === "checking" ? "Checking…" : "Connect to local Ollama"}
            </Button>
          )}
        </div>
      </div>

      <AssistantRuntimeProvider runtime={runtime}>
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 py-2">
            <ThreadPrimitive.Empty>
              <p className="text-small text-secondary">
                Ask about the analysis in front of you, or anything else — the model only knows what you type, plus a
                result summary if you include one. Replies are suggestions, not results: check them against your
                analysis before acting.
              </p>
            </ThreadPrimitive.Empty>
            <ThreadPrimitive.Messages>
              {({ message }) => {
                const original = getExternalStoreMessages<AiChatMessage>(message)[0];
                return message.role === "user" ? (
                  <UserMessage />
                ) : (
                  <AssistantMessage model={chat.selectedModel ?? "Model"} stopped={original?.stopped === true} />
                );
              }}
            </ThreadPrimitive.Messages>
            {chat.error && (
              <p role="alert" className="text-regular text-red-600">
                {chat.error}
              </p>
            )}
          </ThreadPrimitive.Viewport>

          <div className="flex flex-col gap-2 border-t border-default px-3 py-2">
            {chat.attachment ? (
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-small text-secondary">
                  Included: {chat.attachment.label} (result summary)
                </span>
                <Button size="small" variant="default" onClick={() => chat.removeAttachment()}>
                  Remove
                </Button>
              </div>
            ) : preview ? (
              <div className="flex flex-col gap-2">
                <p className="text-small text-secondary">This exact text will be sent with your next message:</p>
                <pre className="max-h-40 overflow-y-auto rounded-md bg-control px-2 py-1.5 text-small whitespace-pre-wrap break-words">
                  {preview.text}
                </pre>
                <div className="flex gap-2">
                  <Button
                    size="small"
                    variant="default"
                    onClick={() => {
                      chat.includeAttachment({
                        analysisId: preview.analysisId,
                        label: preview.label,
                        text: preview.text,
                      });
                      setPreview(null);
                    }}
                  >
                    Include
                  </Button>
                  <Button size="small" variant="default" onClick={() => setPreview(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              snapshot && (
                <Button size="small" variant="default" className="self-start" onClick={() => setPreview(snapshot)}>
                  Include result summary ({snapshot.label})
                </Button>
              )
            )}
            <p className="text-small text-secondary">
              To: Ollama on this computer · Model: {chat.selectedModel ?? "—"} · Attachment:{" "}
              {chat.attachment ? "included" : "none"}
            </p>
            <ComposerPrimitive.Root className="flex items-end gap-2">
              <ComposerPrimitive.Input
                aria-label="Message"
                placeholder={chat.connection === "local" ? "Type a message…" : "Connect to local Ollama to chat"}
                rows={2}
                className="min-w-0 flex-1 resize-none rounded-md border border-default bg-control px-2 py-1.5 text-regular outline-none placeholder:text-secondary"
              />
              <div className="flex flex-col gap-2">
                <ThreadPrimitive.If running={false}>
                  <ComposerPrimitive.Send asChild>
                    <Button variant="default" aria-label="Send">
                      <PaperPlaneTiltIcon className="size-4" /> Send
                    </Button>
                  </ComposerPrimitive.Send>
                </ThreadPrimitive.If>
                <ThreadPrimitive.If running>
                  <ComposerPrimitive.Cancel asChild>
                    <Button variant="default" aria-label="Stop">
                      <StopIcon className="size-4" /> Stop
                    </Button>
                  </ComposerPrimitive.Cancel>
                </ThreadPrimitive.If>
                <Button
                  variant="default"
                  disabled={chat.messages.length === 0 && chat.attachment === null}
                  onClick={() => chat.clear()}
                  aria-label="Clear chat"
                >
                  <TrashIcon className="size-4" /> Clear
                </Button>
              </div>
            </ComposerPrimitive.Root>
          </div>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </div>
  );
}

/** The user's own turn, right-aligned in a bubble. */
function UserMessage() {
  return (
    <MessagePrimitive.Root className="flex flex-col items-end gap-1">
      <span className="text-small text-secondary">You</span>
      <MessagePrimitive.Parts
        components={{
          Text: ({ text }) => (
            <p className="max-w-full rounded-md bg-control px-2.5 py-1.5 text-regular whitespace-pre-wrap break-words">
              {text === "" ? "…" : text}
            </p>
          ),
        }}
      />
    </MessagePrimitive.Root>
  );
}

/** The model's turn, plain text with the untrusted-advice caption. The
 *  `stopped` flag comes from the session's message (bound in
 *  convertMessage), not from the library — the session is the one that
 *  knows the reply was cut short. */
function AssistantMessage({ model, stopped }: { model: string; stopped: boolean }) {
  return (
    <MessagePrimitive.Root className="flex flex-col gap-1">
      <span className="text-small text-secondary">{model}</span>
      <MessagePrimitive.Parts
        components={{
          Text: ({ text }) => (
            <p className="max-w-full rounded-md px-0 py-0 text-regular whitespace-pre-wrap break-words">
              {text === "" ? "…" : text}
            </p>
          ),
        }}
      />
      <span className="text-small text-secondary">
        AI suggestion — verify against your analysis before acting.
        {stopped ? " (Stopped.)" : ""}
      </span>
    </MessagePrimitive.Root>
  );
}

function connectionLabel(connection: string, version: string | null): string {
  switch (connection) {
    case "local":
      return version ? `Local · Ollama ${version}` : "Local";
    case "checking":
      return "Checking…";
    case "unavailable":
      return "Ollama not found";
    case "cloud-enabled":
      return "Cloud features on — blocked";
    case "unsupported-version":
      return "Ollama too old";
    default:
      return "Not connected";
  }
}

/** The local-setup guide: how to install Ollama and turn its cloud
 *  features off. A fixed address, like every other `openLink` target. */
function SetupLink() {
  return (
    <button
      type="button"
      className="text-small text-accent underline underline-offset-2"
      onClick={() => openLink("ollama-setup")}
    >
      local setup guide
    </button>
  );
}
