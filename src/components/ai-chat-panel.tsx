// Embedded AI Chat uses assistant-ui for conversation rendering and Titer's
// project-window session for provider, consent, and result snapshots.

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
import { Button, Input } from "../ui/controls";
import { AI_CHAT_PROVIDERS, type AiProviderId, type KeyPageAiProviderId } from "../lib/ai-providers";
import { buildResultSnapshot, type ResultSnapshot } from "../lib/ai-chat-snapshot";
import { OLLAMA_MIN_VERSION } from "../lib/ollama";
import type { AiChatMessage } from "../lib/ai-chat-session";
import { openLink } from "../native";
import { useAiChat, type AiChatContextValue } from "../store/use-ai-chat";
import { useProjectStore } from "../store/use-project-store";

export function AiChatPanel() {
  const chat = useAiChat();
  return <AiChatThread key={chat.conversationEpoch} chat={chat} />;
}

function AiChatThread({ chat }: { chat: AiChatContextValue }) {
  const { activeNode } = useProjectStore();
  const [preview, setPreview] = React.useState<ResultSnapshot | null>(null);

  // A preview belongs to the analysis it was built from; switching
  // sheets drops it rather than letting it stand for another result.
  React.useEffect(() => {
    setPreview(null);
  }, [activeNode?.id]);

  const snapshot = activeNode ? buildResultSnapshot(activeNode) : null;
  const provider = AI_CHAT_PROVIDERS[chat.provider];
  // For the generic provider the destination is the connected base
  // URL, not a brand name — the consent names the actual address.
  const destination =
    chat.provider === "custom-openai" ? (chat.endpoint ?? provider.destination) : provider.destination;
  const connected = chat.connection === "local" || chat.connection === "hosted";
  const canSend = connected && chat.selectedModel !== null && (chat.connection !== "hosted" || chat.allowHosted);

  // assistant-ui renders the thread and composer; the session is the
  // store. `convertMessage` binds the session's message object to the
  // converted one, so the message components can read session-only
  // state (the stopped flag) back out of it.
  const runtime = useExternalStoreRuntime<AiChatMessage>({
    messages: chat.messages,
    isRunning: chat.pending,
    isSendDisabled: !canSend,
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
      <ProviderConnection chat={chat} />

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
                  <AssistantMessage model={original?.model ?? "AI"} stopped={original?.stopped === true} />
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
              To: {destination} · Model: {chat.selectedModel ?? "—"} · Attachment:{" "}
              {chat.attachment ? "included" : "none"}
            </p>
            <ComposerPrimitive.Root className="flex items-end gap-2">
              <ComposerPrimitive.Input
                aria-label="Message"
                placeholder={
                  !connected
                    ? "Connect a provider to chat"
                    : chat.connection === "hosted" && !chat.allowHosted
                      ? "Allow sending to start chatting"
                      : "Type a message…"
                }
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

const providerKeyLink = {
  openai: "openai-api-key",
  anthropic: "anthropic-api-key",
  gemini: "gemini-api-key",
  muse: "muse-api-key",
  openrouter: "openrouter-api-key",
  deepseek: "deepseek-api-key",
  qwen: "qwen-api-key",
  kimi: "kimi-api-key",
  glm: "glm-api-key",
} as const satisfies Record<KeyPageAiProviderId, Parameters<typeof openLink>[0]>;

function ProviderConnection({ chat }: { chat: AiChatContextValue }) {
  const [apiKey, setApiKey] = React.useState("");
  const [endpoint, setEndpoint] = React.useState("");
  const provider = AI_CHAT_PROVIDERS[chat.provider];
  const local = chat.provider === "ollama-local";
  const custom = chat.provider === "custom-openai";
  const destination = custom ? (chat.endpoint ?? provider.destination) : provider.destination;
  const connected = chat.connection === "local" || chat.connection === "hosted";
  const checking = chat.connection === "checking";
  const keyLink =
    chat.provider === "ollama-local" || chat.provider === "custom-openai"
      ? null
      : providerKeyLink[chat.provider];
  const localFailure: Record<string, string> = {
    unavailable: "Ollama isn’t running on this computer.",
    "cloud-enabled": "Turn off Ollama’s cloud features and restart Ollama.",
    "unsupported-version": `Update Ollama to ${OLLAMA_MIN_VERSION} or newer.`,
  };

  return (
    <div className="flex flex-col gap-2 border-b border-default px-3 py-2">
      <div className="flex items-center gap-2">
        <ChatCircleIcon className="size-4 shrink-0 text-secondary" />
        <span className="text-strong">AI Chat</span>
        <span className="text-small text-secondary" role="status">
          {connected
            ? chat.version
              ? `Local · Ollama ${chat.version}`
              : "Connected"
            : checking
              ? "Connecting…"
              : "Not connected"}
        </span>
      </div>
      <label className="flex items-center gap-2 text-small">
        Provider
        <select
          aria-label="Provider"
          className="min-w-0 flex-1 rounded-md border border-default bg-control px-2 py-1 text-regular"
          value={chat.provider}
          disabled={checking || chat.pending}
          onChange={(event) => {
            setApiKey("");
            setEndpoint("");
            chat.selectProvider(event.target.value as AiProviderId);
          }}
        >
          {Object.entries(AI_CHAT_PROVIDERS).map(([id, option]) => (
            <option key={id} value={id}>
              {option.label}
              {id === "ollama-local" ? " (local)" : " (API)"}
            </option>
          ))}
        </select>
      </label>
      {connected ? (
        <>
          <div className="flex items-center gap-2">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-small">
              Model
              <select
                aria-label="Model"
                className="min-w-0 flex-1 rounded-md border border-default bg-control px-2 py-1 text-regular"
                value={chat.selectedModel ?? ""}
                disabled={chat.pending}
                onChange={(event) => chat.selectModel(event.target.value || null)}
              >
                <option value="">Choose a model…</option>
                {chat.models.map((model) => (
                  <option key={model} value={model}>
                    {model}
                  </option>
                ))}
              </select>
            </label>
            <Button size="small" onClick={chat.disconnect} disabled={chat.pending}>
              Disconnect
            </Button>
          </div>
          {chat.models.length === 0 && (
            <p className="text-small text-secondary">No supported text models are available.</p>
          )}
          {chat.connection === "hosted" && (
            <label className="flex items-start gap-2 text-small">
              <input
                type="checkbox"
                checked={chat.allowHosted}
                disabled={chat.pending}
                onChange={(event) => chat.setAllowHosted(event.target.checked)}
              />
              Allow sending messages and conversation history to {destination}. API charges and provider
              privacy policies apply.
            </label>
          )}
          {chat.messages.length > 0 && (
            <p className="text-small text-secondary">Switching providers starts a new chat.</p>
          )}
        </>
      ) : local ? (
        <>
          <p className="text-small text-secondary">
            {localFailure[chat.connection] ?? "Use an Ollama model running on this computer."} <SetupLink />
          </p>
          <Button disabled={checking} onClick={() => void chat.connect()}>
            Connect to local Ollama
          </Button>
        </>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const key = apiKey.trim();
            if (!key || checking) return;
            const url = endpoint.trim();
            if (custom && !url) return;
            setApiKey("");
            void chat.connect(key, custom ? url : undefined);
          }}
        >
          <p className="text-small text-secondary">
            {custom ? (
              <>
                Use any OpenAI-compatible API: enter its base URL and an API key for it. Messages go to that
                address only. This connection lasts until you close the project window or disconnect.
              </>
            ) : (
              <>
                Use a {provider.label} developer API key. This connection lasts until you close the project window
                or disconnect. API billing is handled separately by the provider.
              </>
            )}
          </p>
          {custom && (
            <Input
              aria-label="Custom endpoint URL"
              type="url"
              autoComplete="off"
              spellCheck={false}
              placeholder="https://api.example.com/v1/"
              value={endpoint}
              disabled={checking}
              onChange={(event) => setEndpoint(event.target.value)}
            />
          )}
          <div className="flex gap-2">
            <Input
              aria-label={`${provider.label} API key`}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="API key"
              value={apiKey}
              disabled={checking}
              onChange={(event) => setApiKey(event.target.value)}
            />
            <Button type="submit" disabled={checking || !apiKey.trim() || (custom && !endpoint.trim())}>
              Connect
            </Button>
          </div>
          {keyLink && (
            <button
              type="button"
              className="self-start text-small text-accent underline underline-offset-2"
              onClick={() => openLink(keyLink)}
            >
              Get an API key
            </button>
          )}
          {custom && (
            <p className="text-small text-secondary">
              Get an API key from the provider at that address — there is no single key page for a custom
              endpoint.
            </p>
          )}
        </form>
      )}
    </div>
  );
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
