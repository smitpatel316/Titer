// Embedded AI Chat uses assistant-ui for conversation rendering and Titer's
// project-window session for provider, consent, and result snapshots.

import React from "react";
import Markdown from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
// KaTeX math styling lives in src/styles.css (imported by the app entry
// and the Playwright fixtures), NOT here: a static `.css` import in this
// module breaks the Node-based suite (tests/checks.ts reaches this panel
// via match-preview -> inspector, and Node/tsx cannot load `.css`).
import {
  ActionBarPrimitive,
  AssistantRuntimeProvider,
  bindExternalStoreMessage,
  ComposerPrimitive,
  getExternalStoreMessages,
  MessagePrimitive,
  ThreadListItemPrimitive,
  ThreadListPrimitive,
  ThreadPrimitive,
  useExternalStoreRuntime,
} from "@assistant-ui/react";
import {
  ArrowClockwiseIcon,
  CaretDownIcon,
  CaretRightIcon,
  CheckIcon,
  CopyIcon,
  PaperclipIcon,
  PaperPlaneTiltIcon,
  PencilSimpleIcon,
  PlusIcon,
  Sparkle,
  StopIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { Button, cn, IconButton, Input, Select } from "../ui/controls";
import {
  AI_CHAT_EFFORT_LABELS,
  AI_CHAT_EFFORTS,
  AI_CHAT_PROVIDERS,
  modelSupportsEffort,
  type AiProviderId,
  type KeyPageAiProviderId,
} from "../lib/ai-providers";
import { buildResultSnapshot, type ResultSnapshot } from "../lib/ai-chat-snapshot";
import { chatContextBytes, MAX_CHAT_CONTEXT_BYTES } from "../lib/ai-chat-threads";
import { OLLAMA_MIN_VERSION, type AiChatToolCall } from "../lib/ollama";
import type { AiChatMessage } from "../lib/ai-chat-session";
import { confirmDelete, confirmRevert, openLink } from "../native";
import { useAiChat, type AiChatContextValue } from "../store/use-ai-chat";
import { useProjectStore } from "../store/use-project-store";
import { AiTurnCard } from "./ai-turn-card";
import {
  captureAiTurnSnapshot,
  restoreAiTurnSnapshot,
  summarizeAiTurnDiff,
  type AiTurnDiff,
  type AiTurnSnapshot,
} from "../lib/ai-chat-context";

export function AiChatPanel() {
  const chat = useAiChat();
  return <AiChatThread key={chat.conversationEpoch} chat={chat} />;
}

function AiChatThread({ chat }: { chat: AiChatContextValue }) {
  const project = useProjectStore();
  const { activeNode } = project;
  // A5-2: snapshot the document before each AI turn; when the turn
  // ends, summarize what it changed and offer a single-click revert
  // (one undo step via applyScript) on the turn card.
  const turnSnapshot = React.useRef<AiTurnSnapshot | null>(null);
  const [turnCard, setTurnCard] = React.useState<{
    diff: AiTurnDiff;
    snapshot: AiTurnSnapshot;
    reverted: boolean;
    /** Project revision when the turn ended (sweep 176 C10). */
    revision: number;
  } | null>(null);
  const captureTurn = () => {
    turnSnapshot.current = captureAiTurnSnapshot({
      nodes: project.nodes,
      rootOrder: project.rootOrder,
      childOrder: project.childOrder,
      activeNodeId: project.activeNodeId,
    });
    setTurnCard(null);
  };
  const wasPendingTurn = React.useRef(false);
  React.useEffect(() => {
    if (chat.pending) {
      wasPendingTurn.current = true;
    } else if (wasPendingTurn.current && turnSnapshot.current) {
      wasPendingTurn.current = false;
      const snapshot = turnSnapshot.current;
      turnSnapshot.current = null;
      const diff = summarizeAiTurnDiff(snapshot.state, {
        nodes: project.nodes,
        rootOrder: project.rootOrder,
        childOrder: project.childOrder,
        activeNodeId: project.activeNodeId,
      });
      if (diff.totalChanges > 0)
        setTurnCard({ diff, snapshot, reverted: false, revision: project.revision });
    }
    // project identity changes every edit; the pending edge is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat.pending]);
  const [preview, setPreview] = React.useState<ResultSnapshot | null>(null);
  const previewPanel = React.useRef<HTMLDivElement>(null);
  // The Add-result button unmounts while its preview is open, so the
  // invoker ref is re-pointed at the new node by the callback ref and
  // the focus lands in an effect after the preview closes.
  const addResultButton = React.useRef<HTMLButtonElement>(null);
  const focusInvokerOnClose = React.useRef(false);
  const composerInput = React.useRef<HTMLTextAreaElement>(null);
  // Transcript scroll (seq 752): follow the reply while streaming and
  // land on the final text when the turn completes — a completed
  // reply below the fold looked like a silently dead conversation.
  // Following stops the moment the user scrolls up to read, and
  // resumes when they scroll back near the bottom, send a message,
  // or switch threads.
  const viewportRef = React.useRef<HTMLDivElement>(null);
  const pinnedToBottom = React.useRef(true);
  const previousMessageCount = React.useRef(0);

  React.useEffect(() => {
    pinnedToBottom.current = true;
  }, [chat.activeThreadId]);

  React.useEffect(() => {
    const count = chat.messages.length;
    // A send appends the user message and the empty assistant turn
    // together; either way a new user message re-pins the transcript.
    if (chat.messages.slice(previousMessageCount.current).some((message) => message.role === "user")) {
      pinnedToBottom.current = true;
    }
    previousMessageCount.current = count;
    if (!pinnedToBottom.current) return;
    const frame = requestAnimationFrame(() => {
      // Recheck inside the frame: scrolling up after this frame was
      // queued clears the pin, and must not be overridden back down.
      if (!pinnedToBottom.current) return;
      const viewport = viewportRef.current;
      if (viewport) viewport.scrollTop = viewport.scrollHeight;
    });
    return () => cancelAnimationFrame(frame);
  }, [chat.messages, chat.pending, chat.error]);

  const handleViewportScroll = () => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    pinnedToBottom.current = viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 80;
  };
  // Screen-reader completion announcement. Streaming chunks never
  // write here (token-by-token would spam), and the streaming text
  // itself is aria-live="off"; this updates once, when a run ends.
  // It clears when a run starts: writing the identical "finished"
  // text over itself would leave the live region unchanged, and a
  // screen reader would not re-announce the second reply.
  const [announcement, setAnnouncement] = React.useState("");
  const wasPending = React.useRef(false);
  React.useEffect(() => {
    if (chat.pending) {
      setAnnouncement("");
    } else if (wasPending.current && !chat.error) {
      const last = [...chat.messages].reverse().find((message) => message.role === "assistant");
      if (last) setAnnouncement(last.stopped ? "Assistant reply stopped." : "Assistant reply finished.");
    }
    wasPending.current = chat.pending;
  }, [chat.pending, chat.messages, chat.error]);

  // A preview belongs to the analysis it was built from; switching
  // sheets drops it rather than letting it stand for another result.
  React.useEffect(() => {
    setPreview(null);
  }, [activeNode?.id]);

  React.useEffect(() => {
    if (preview) previewPanel.current?.focus();
  }, [preview]);

  React.useEffect(() => {
    if (!preview && focusInvokerOnClose.current) {
      focusInvokerOnClose.current = false;
      addResultButton.current?.focus();
    }
  }, [preview]);

  const closePreview = () => {
    setPreview(null);
    composerInput.current?.focus();
  };

  // Escape/Cancel leave the preview the way a dialog does: focus back
  // to the button that opened it. Include keeps the composer focus.
  const closePreviewToInvoker = () => {
    focusInvokerOnClose.current = true;
    setPreview(null);
  };

  const snapshot = activeNode && !chat.attachment && !preview ? buildResultSnapshot(activeNode) : null;
  const provider = AI_CHAT_PROVIDERS[chat.provider];
  const destination = chat.endpoint ?? provider.destination;
  const connected = chat.connection === "local" || chat.connection === "hosted";
  const sendBlock = !connected
    ? "Connect a provider"
    : chat.selectedModel === null
      ? "Choose a model"
      : chat.connection === "hosted" && !chat.allowHosted
        ? "Allow sending to start chatting"
        : null;

  // The backend caps a conversation at 128 KB; warn once the open
  // thread is three-quarters there, so a long thread gets a new chat
  // before the next send fails with "Start a new chat".
  const contextRatio =
    chatContextBytes(chat.messages, chat.attachment?.text ?? null) / MAX_CHAT_CONTEXT_BYTES;
  const lastAssistant = [...chat.messages].reverse().find((message) => message.role === "assistant");
  const lastAssistantId = lastAssistant?.id;
  // A failed turn's error renders on its message (seq 752); the
  // banner only carries errors with no message to ride on.
  const bannerError = connected && chat.error && lastAssistant?.error !== chat.error ? chat.error : null;
  // While a reply is in flight the transcript says so, in place —
  // after tool calls finish there can be a long gap before final
  // text, and silence there looked like a dead conversation.
  const generatingLabel =
    (lastAssistant?.toolCalls?.length ?? 0) > 0 &&
    lastAssistant?.content === "" &&
    lastAssistant.toolCalls?.every((call) => call.status === "done" || call.status === "error")
      ? "Tools finished — generating reply…"
      : "Generating reply…";

  // assistant-ui renders the thread and composer; the session is the
  // store. `convertMessage` binds the session's message object to the
  // converted one, so the message components can read session-only
  // state (the stopped flag) back out of it. The thread list adapter
  // is the session's stored threads: switching, renaming, and
  // deleting a thread all go through the session.
  const runtime = useExternalStoreRuntime<AiChatMessage>({
    messages: chat.messages,
    isRunning: chat.pending,
    isSendDisabled: sendBlock !== null,
    adapters: {
      threadList: {
        threads: chat.threads.map((thread) => ({ status: "regular" as const, id: thread.id, title: thread.title })),
        onSwitchToThread: (id) => chat.switchThread(id),
        onSwitchToNewThread: () => chat.newThread(),
        onRename: (id, title) => chat.renameThread(id, title),
        // Deleting a stored conversation has no undo, so it asks
        // first, like every other delete in the app (seq 698).
        onDelete: async (id) => {
          const title = chat.threads.find((thread) => thread.id === id)?.title ?? "New chat";
          if (await confirmDelete(`Delete “${title}”?`, "This conversation will be deleted. You can't undo this."))
            chat.deleteThread(id);
        },
      },
    },
    onNew: async (message) => {
      const text = message.content
        .filter((part): part is { readonly type: "text"; readonly text: string } => part.type === "text")
        .map((part) => part.text)
        .join("");
      if (text.trim() === "") return;
      captureTurn();
      await chat.send(text);
    },
    onReload: async () => {
      captureTurn();
      await chat.reload();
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
    <section className="flex h-full min-h-0 min-w-0 flex-col" aria-label="AI Chat">
      <ProviderConnection chat={chat} connected={connected} />
      <span data-testid="chat-announcer" role="status" className="sr-only">
        {announcement}
      </span>

      <AssistantRuntimeProvider runtime={runtime}>
        <ChatThreadList chat={chat} />
        <ThreadPrimitive.Root className="flex min-h-0 flex-1 flex-col">
          <ThreadPrimitive.Viewport
            ref={viewportRef}
            autoScroll={false}
            onScroll={handleViewportScroll}
            role="log"
            aria-label="Conversation"
            aria-live="polite"
            className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 py-3"
          >
            {!preview && (
              <ThreadPrimitive.Empty>
                <div className="m-auto flex max-w-56 flex-col items-center gap-2 py-3 text-center">
                  <span className="grid size-9 place-items-center rounded-xl bg-control text-accent-text">
                    <Sparkle className="size-5" aria-hidden="true" />
                  </span>
                  <p className="text-strong">Ask about your analysis</p>
                  <p className="text-small text-secondary">Type a question or attach a result summary for context.</p>
                </div>
              </ThreadPrimitive.Empty>
            )}
            <ThreadPrimitive.Messages>
              {({ message }) => {
                const original = getExternalStoreMessages<AiChatMessage>(message)[0];
                return (
                  <ChatMessage
                    own={message.role === "user"}
                    model={original?.model}
                    stopped={original?.stopped}
                    error={original?.error}
                    hasContent={(original?.content.length ?? 0) > 0}
                    providerLabel={provider.label}
                    toolCalls={original?.toolCalls}
                    canReload={original?.id === lastAssistantId && !chat.pending}
                    onRetry={() => {
                      // Sweep 176 C10: retry captures a fresh turn
                      // snapshot like onNew/onReload — bypassing it
                      // left diff/revert describing the previous turn.
                      captureTurn();
                      void chat.reload();
                    }}
                    onConfirm={(toolCallId, approved) => chat.confirmTool(toolCallId, approved)}
                  />
                );
              }}
            </ThreadPrimitive.Messages>
            {turnCard && !chat.pending && (
              <AiTurnCard
                diff={turnCard.diff}
                reverted={turnCard.reverted}
                onFocusNode={(nodeId) => project.setActiveNode(nodeId)}
                onRevert={async () => {
                  // Sweep 176 C10: reverting restores the whole
                  // pre-turn snapshot, so edits made after the turn
                  // would be wiped too — say so and ask first.
                  if (
                    project.revision !== turnCard.revision &&
                    !(await confirmRevert(
                      "Revert this AI turn?",
                      "The project changed after this turn. Reverting restores the project as it was before the turn, undoing those later edits as well (one Undo step brings everything back).",
                    ))
                  ) {
                    return;
                  }
                  const restored = restoreAiTurnSnapshot(turnCard.snapshot);
                  project.applyScript(restored);
                  setTurnCard({ ...turnCard, reverted: true });
                }}
              />
            )}
            {chat.pending && (
              <p role="status" className="flex items-center gap-2 text-small text-secondary">
                <span className="size-2 shrink-0 animate-pulse rounded-full bg-accent" aria-hidden="true" />
                {generatingLabel}
              </p>
            )}
            {bannerError && (
              <p role="alert" className="text-regular text-red-700 dark:text-red-400">
                {bannerError}
              </p>
            )}
          </ThreadPrimitive.Viewport>

          <div className="flex shrink-0 flex-col gap-2 border-t border-separator px-3 py-2.5">
            {chat.attachment ? (
              <div className="flex min-w-0 items-center gap-1.5 rounded-md bg-control px-2 py-1">
                <PaperclipIcon className="size-3.5 shrink-0 text-secondary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate text-small" title={chat.attachment.label}>
                  {chat.attachment.label}
                </span>
                <Button
                  size="small"
                  variant="ghost"
                  onClick={() => {
                    chat.removeAttachment();
                    composerInput.current?.focus();
                  }}
                  aria-label="Remove result summary"
                >
                  Remove
                </Button>
              </div>
            ) : preview ? (
              /* eslint-disable jsx-a11y/no-noninteractive-element-interactions -- Escape closes the preview; focus sits on this container or a button inside it, and the group takes no other input */
              <div
                className="flex min-w-0 flex-col gap-2 rounded-lg border border-separator p-2"
                aria-label="Result summary preview"
                role="group"
                ref={previewPanel}
                tabIndex={-1}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    closePreviewToInvoker();
                  }
                }}
              >
                <p className="text-strong">Result summary</p>
                <p className="text-small text-secondary">
                  Include this text with your next message to {destination}.
                </p>
                <pre className="max-h-28 overflow-y-auto rounded-md bg-control px-2 py-1.5 text-small whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
                  {preview.text}
                </pre>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={closePreviewToInvoker}>
                    Cancel
                  </Button>
                  <Button
                    variant="accent"
                    onClick={() => {
                      chat.includeAttachment(preview);
                      closePreview();
                    }}
                  >
                    Include
                  </Button>
                </div>
              </div>
              /* eslint-enable jsx-a11y/no-noninteractive-element-interactions */
            ) : null}
            {chat.provider === "custom-openai" && chat.endpoint && (
              <p className="text-small text-secondary [overflow-wrap:anywhere]">To: {chat.endpoint}</p>
            )}
            {contextRatio >= 0.75 && (
              <p className="text-small text-secondary">
                Context {Math.round(contextRatio * 100)}% full — start a new chat before it fills.
              </p>
            )}
            {sendBlock && (
              <p id="chat-send-block" className="sr-only">
                {sendBlock}
              </p>
            )}
            <ComposerPrimitive.Root className="flex min-w-0 flex-col rounded-lg border border-separator focus-within:border-accent">
              <ComposerPrimitive.Input
                ref={composerInput}
                aria-label="Message"
                aria-describedby={sendBlock ? "chat-composer-hint chat-send-block" : "chat-composer-hint"}
                placeholder={sendBlock ?? "Type a message…"}
                rows={2}
                className="max-h-24 min-w-0 resize-none bg-transparent px-2.5 pt-2 text-regular outline-none placeholder:text-secondary"
              />
              <div className="flex items-center gap-1 p-1">
                {snapshot && (
                  <Button
                    ref={(el) => {
                      addResultButton.current = el;
                    }}
                    variant="ghost"
                    className="min-w-0"
                    aria-label="Add result summary"
                    title={snapshot.label}
                    onClick={() => setPreview(snapshot)}
                  >
                    <PaperclipIcon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Add result</span>
                  </Button>
                )}
                <ThreadPrimitive.If running={false}>
                  <ComposerPrimitive.Send asChild>
                    <Button
                      variant="accent"
                      className="ml-auto shrink-0"
                      onClick={() => composerInput.current?.focus()}
                    >
                      <PaperPlaneTiltIcon className="size-4" aria-hidden="true" /> Send
                    </Button>
                  </ComposerPrimitive.Send>
                </ThreadPrimitive.If>
                <ThreadPrimitive.If running>
                  <ComposerPrimitive.Cancel asChild>
                    <Button className="ml-auto shrink-0" onClick={() => composerInput.current?.focus()}>
                      <StopIcon className="size-4" aria-hidden="true" /> Stop
                    </Button>
                  </ComposerPrimitive.Cancel>
                </ThreadPrimitive.If>
              </div>
            </ComposerPrimitive.Root>
            <p className="text-small text-secondary">
              <span id="chat-composer-hint">Enter to send · Shift+Enter for a new line.</span> Verify AI replies
              against your results.
            </p>
          </div>
        </ThreadPrimitive.Root>
      </AssistantRuntimeProvider>
    </section>
  );
}

function ChatMessage({
  own,
  model,
  stopped,
  error,
  hasContent,
  providerLabel,
  toolCalls,
  canReload,
  onRetry,
  onConfirm,
}: {
  own: boolean;
  model?: string;
  stopped?: boolean;
  /** The turn's failure (seq 752), rendered as an error entry. */
  error?: string;
  hasContent?: boolean;
  providerLabel?: string;
  toolCalls?: AiChatToolCall[];
  canReload?: boolean;
  onRetry: () => void;
  onConfirm: (toolCallId: string, approved: boolean) => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const copyTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  React.useEffect(
    () => () => {
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    },
    [],
  );
  const markCopied = () => {
    setCopied(true);
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => {
      copyTimer.current = null;
      setCopied(false);
    }, 2000);
  };
  return (
    <MessagePrimitive.Root className={cn("flex min-w-0 flex-col gap-1", own && "items-end")}>
      <span className="max-w-full truncate text-small text-secondary" title={own ? undefined : model}>
        {own ? "You" : (model ?? "AI")}
      </span>
      {/* A failed turn with no text shows its error entry, not the
          streaming ellipsis. */}
      {!(error && !hasContent) && (
        <MessagePrimitive.Parts
          components={{
            Text: ({ text }) =>
              own ? (
                <p
                  className={cn(
                    "max-w-full text-regular whitespace-pre-wrap [overflow-wrap:anywhere] select-text",
                    "rounded-lg bg-control px-2.5 py-1.5",
                  )}
                >
                  {text}
                </p>
              ) : (
                <AssistantMarkdown text={text} />
              ),
          }}
        />
      )}
      {!own && toolCalls && toolCalls.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1" aria-label="Tool activity">
          {toolCalls.map((call) => (
            <ToolCallRow key={call.id} call={call} onConfirm={onConfirm} />
          ))}
        </div>
      )}
      {stopped && <span className="text-small text-secondary">Stopped</span>}
      {!own && error && (
        <div role="alert" className="flex min-w-0 flex-col gap-1 rounded-md bg-control px-2.5 py-2">
          <p className="text-regular text-red-700 [overflow-wrap:anywhere] dark:text-red-400">
            {hasContent ? "Reply incomplete. " : ""}
            {error}
          </p>
          <p className="text-small text-secondary">
            {providerLabel}
            {model ? ` · ${model}` : ""}
          </p>
          {canReload && (
            <div>
              <Button size="small" variant="accent" onClick={onRetry}>
                <ArrowClockwiseIcon className="size-3.5" aria-hidden="true" /> Retry
              </Button>
            </div>
          )}
        </div>
      )}
      {!own && (
        <ActionBarPrimitive.Root className="flex items-center gap-0.5">
          <ActionBarPrimitive.Copy
            onClick={markCopied}
            className="grid size-6 place-items-center rounded-md text-secondary hover:bg-control hover:text-strong disabled:opacity-40"
            aria-label={copied ? "Copied" : "Copy reply"}
            title={copied ? "Copied" : "Copy reply"}
          >
            {copied ? (
              <CheckIcon className="size-3.5 text-accent-text" aria-hidden="true" />
            ) : (
              <CopyIcon className="size-3.5" aria-hidden="true" />
            )}
          </ActionBarPrimitive.Copy>
          {canReload && (
            <ActionBarPrimitive.Reload
              className="grid size-6 place-items-center rounded-md text-secondary hover:bg-control hover:text-strong disabled:opacity-40"
              aria-label="Regenerate reply"
              title="Regenerate reply"
            >
              <ArrowClockwiseIcon className="size-3.5" aria-hidden="true" />
            </ActionBarPrimitive.Reload>
          )}
          <span role="status" aria-live="polite" className="sr-only">
            {copied ? "Copied" : ""}
          </span>
        </ActionBarPrimitive.Root>
      )}
    </MessagePrimitive.Root>
  );
}

// The saved conversations for this project + provider, above the open
// thread. Collapsed by default so the list never crowds the chat; the
// New button starts a fresh thread and keeps the old one. Rename is a
// custom inline edit — the library has no rename primitive in 0.15.38 —
// committed on Enter or blur, cancelled on Escape.
function ChatThreadList({ chat }: { chat: AiChatContextValue }) {
  const [open, setOpen] = React.useState(false);
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState("");
  const activeId = chat.activeThreadId;

  const commitRename = (id: string) => {
    setRenamingId(null);
    chat.renameThread(id, draft);
  };

  return (
    <ThreadListPrimitive.Root className="flex shrink-0 flex-col border-b border-separator">
      <div className="flex min-w-0 items-center gap-1 px-3 py-1.5">
        <button
          type="button"
          className="min-w-0 flex-1 truncate text-left text-small text-secondary hover:text-strong"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          Conversations{chat.threads.length > 0 ? ` (${chat.threads.length})` : ""}
        </button>
        <Button
          size="small"
          variant="ghost"
          onClick={() => chat.newThread()}
          disabled={chat.pending}
          aria-label="New conversation"
        >
          <PlusIcon className="size-3.5" aria-hidden="true" /> New
        </Button>
      </div>
      {open && chat.threads.length > 0 && (
        <div className="max-h-40 overflow-y-auto px-1 pb-1" role="list" aria-label="Saved conversations">
          <ThreadListPrimitive.Items>
            {({ threadListItem }) => {
              const id = threadListItem.id;
              const title = threadListItem.title ?? "New chat";
              const active = id === activeId;
              if (renamingId === id) {
                return (
                  <div key={id} className="flex min-w-0 items-center gap-1 rounded-md bg-control px-2 py-1">
                    <Input
                      autoFocus
                      aria-label="Rename conversation"
                      value={draft}
                      onChange={(event) => setDraft(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") commitRename(id);
                        if (event.key === "Escape") setRenamingId(null);
                      }}
                      onBlur={() => commitRename(id)}
                    />
                  </div>
                );
              }
              return (
                <ThreadListItemPrimitive.Root
                  key={id}
                  className={cn(
                    "group flex min-w-0 items-center gap-0.5 rounded-md px-2 py-1",
                    active && "bg-control",
                  )}
                  role="listitem"
                >
                  <ThreadListItemPrimitive.Trigger
                    className="min-w-0 flex-1 truncate text-left text-small hover:text-strong"
                    title={title}
                  >
                    <ThreadListItemPrimitive.Title fallback="New chat" />
                  </ThreadListItemPrimitive.Trigger>
                  <button
                    type="button"
                    className="grid size-6 shrink-0 place-items-center rounded-md text-secondary hover:bg-control hover:text-strong focus-visible:opacity-100"
                    aria-label={`Rename ${title}`}
                    title="Rename"
                    disabled={chat.pending}
                    onClick={() => {
                      setDraft(title);
                      setRenamingId(id);
                    }}
                  >
                    <PencilSimpleIcon className="size-3.5" aria-hidden="true" />
                  </button>
                  <ThreadListItemPrimitive.Delete
                    className="grid size-6 shrink-0 place-items-center rounded-md text-secondary hover:bg-control hover:text-strong focus-visible:opacity-100"
                    aria-label={`Delete ${title}`}
                    title="Delete"
                  >
                    <TrashIcon className="size-3.5" aria-hidden="true" />
                  </ThreadListItemPrimitive.Delete>
                </ThreadListItemPrimitive.Root>
              );
            }}
          </ThreadListPrimitive.Items>
        </div>
      )}
    </ThreadListPrimitive.Root>
  );
}

// One tool call inside an assistant reply: a compact activity row,
// collapsed by default to a mark + plain label ("✓ Read g-viab graph")
// so the assistant text stays primary (seq 763). The outcome and the
// raw result sit behind the row's expand control; an error's outcome
// stays visible without expanding, so failures never hide. While it
// runs it shows an ellipsis. A gated call waits here for the user's
// [Run] / [Cancel] — one decision per call, no "always allow" — and
// counts down the backend's answer deadline (seq 691): unanswered, the
// call is not run, and the row says so before it happens instead of
// the model reporting a decline nobody made. The row scrolls itself
// into view when the decision appears, so it cannot sit unseen below
// the fold while the clock runs. The raw tool result renders only
// inside the expanded row; the model summarises it in its reply text.
function ToolCallRow({
  call,
  onConfirm,
}: {
  call: AiChatToolCall;
  onConfirm: (toolCallId: string, approved: boolean) => void;
}) {
  const awaiting = call.status === "awaiting-confirmation";
  const rowRef = React.useRef<HTMLDivElement>(null);
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    if (!awaiting) return;
    rowRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [awaiting]);
  const secondsLeft =
    awaiting && call.confirmDeadlineAt !== undefined
      ? Math.max(0, Math.ceil((call.confirmDeadlineAt - now) / 1000))
      : null;
  const mark =
    call.status === "done" ? "✓" : call.status === "error" ? "✗" : call.status === "awaiting-confirmation" ? "?" : "…";
  const [expanded, setExpanded] = React.useState(false);
  // What the expand control reveals: the raw result when this session
  // has it, else the stored one-line outcome (restored threads). An
  // empty raw result falls back too, so a done row still expands to
  // its outcome instead of losing the toggle entirely.
  const detail = call.detail ? call.detail : call.resultSummary;
  const resolved = call.status === "done" || call.status === "error";
  // An error's outcome is part of the collapsed row; expanding then
  // only adds the raw detail, so no toggle when there is none.
  const expandable =
    resolved &&
    detail !== undefined &&
    detail !== "" &&
    !(call.status === "error" && detail === call.resultSummary);
  // The error outcome is part of the visible label, so it is part of
  // the expand control's accessible name too (PR #95 review).
  const outcome = call.status === "error" && call.resultSummary ? ` — ${call.resultSummary}` : "";
  const statusText =
    call.status === "done"
      ? "Completed: "
      : call.status === "error"
        ? "Failed: "
        : call.status === "awaiting-confirmation"
          ? "Waiting for confirmation: "
          : "Running: ";
  const label = (
    <>
      <span aria-hidden="true">{mark} </span>
      <span className="sr-only">{statusText}</span>
      {call.summary}
      {outcome}
    </>
  );
  return (
    <div ref={rowRef} className="flex min-w-0 flex-col gap-1 rounded-md bg-control px-2 py-1.5">
      {expandable ? (
        <button
          type="button"
          className="flex min-w-0 items-start gap-1 text-left text-small text-secondary [overflow-wrap:anywhere] hover:text-strong"
          aria-expanded={expanded}
          aria-label={`${expanded ? "Hide" : "Show"} details: ${call.summary}${outcome}`}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? (
            <CaretDownIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          ) : (
            <CaretRightIcon className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
          )}
          <span className="min-w-0">{label}</span>
        </button>
      ) : (
        <p className="min-w-0 text-small text-secondary [overflow-wrap:anywhere]">{label}</p>
      )}
      {expandable && expanded && (
        <>
          {call.status === "done" && call.detail !== undefined && call.resultSummary && call.resultSummary !== detail && (
            <p className="min-w-0 text-small text-secondary [overflow-wrap:anywhere]">{call.resultSummary}</p>
          )}
          <pre className="max-h-64 max-w-full overflow-auto rounded-md bg-surface px-2 py-1.5 text-small whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
            {detail}
          </pre>
        </>
      )}
      {awaiting && (
        <div className="flex flex-wrap items-center gap-2">
          <span role="alert" className="sr-only">
            Waiting for confirmation: {call.summary}. Activate Run to allow this tool, or Cancel to decline.
          </span>
          <Button size="small" variant="accent" onClick={() => onConfirm(call.id, true)}>
            Run
          </Button>
          <Button size="small" variant="ghost" onClick={() => onConfirm(call.id, false)}>
            Cancel
          </Button>
          {secondsLeft !== null && (
            <span aria-hidden="true" className="text-small text-secondary">
              No answer in {secondsLeft}s — then it won't run.
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// Assistant replies render as markdown + math. Deliberately no
// rehype-raw: raw HTML in model output stays inert text, never DOM.
// Streaming-safe: react-markdown re-parses each chunk, and an unclosed
// fence or $$ mid-stream degrades to literal text instead of crashing.
// KaTeX renders with throwOnError off, so malformed math shows as red
// text rather than taking the message down.
function AssistantMarkdown({ text }: { text: string }) {
  if (text === "") {
    return (
      <p aria-live="off" className="max-w-full text-regular whitespace-pre-wrap [overflow-wrap:anywhere] select-text">
        …
      </p>
    );
  }
  return (
    <div
      aria-live="off"
      data-testid="assistant-markdown"
      className="flex max-w-full min-w-0 flex-col gap-2 text-regular [overflow-wrap:anywhere] select-text"
    >
      <Markdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false }]]}
        components={{
          h1: ({ children }) => <h1 className="text-strong text-lg">{children}</h1>,
          h2: ({ children }) => <h2 className="text-strong text-base">{children}</h2>,
          h3: ({ children }) => <h3 className="text-strong">{children}</h3>,
          h4: ({ children }) => <h4 className="text-strong">{children}</h4>,
          p: ({ children }) => <p className="whitespace-pre-wrap">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5">{children}</ol>,
          li: ({ children }) => <li className="pl-1">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-separator pl-2 text-secondary">{children}</blockquote>
          ),
          code: ({ children, className }) =>
            // A code block gets <pre><code>; inline code gets bare <code>.
            // The pre branch below handles the block case, so a bare code
            // element here is always inline.
            className ? (
              <code className={className}>{children}</code>
            ) : (
              <code className="rounded bg-control px-1 py-0.5 text-small">{children}</code>
            ),
          pre: ({ children }) => (
            <pre className="max-w-full overflow-x-auto rounded-md bg-control px-2 py-1.5 text-small">{children}</pre>
          ),
          table: ({ children }) => (
            <div className="max-w-full overflow-x-auto">
              <table className="border-collapse">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border border-separator px-2 py-1 text-left text-strong">{children}</th>
          ),
          td: ({ children }) => <td className="border border-separator px-2 py-1">{children}</td>,
          // Model links are not navigable inside the app: show the text
          // with the URL on hover instead of letting a click navigate
          // the webview away.
          a: ({ children, href }) => (
            <span className="text-accent-text underline underline-offset-2" title={href}>
              {children}
            </span>
          ),
        }}
      >
        {text}
      </Markdown>
    </div>
  );
}

const providerKeyLink = {
  openai: "openai-api-key",
  anthropic: "anthropic-api-key",
  gemini: "gemini-api-key",
  openrouter: "openrouter-api-key",
  deepseek: "deepseek-api-key",
  qwen: "qwen-api-key",
  kimi: "kimi-api-key",
  glm: "glm-api-key",
  muse: "muse-api-key",
} as const satisfies Record<KeyPageAiProviderId, Parameters<typeof openLink>[0]>;

const providerOptions = Object.entries(AI_CHAT_PROVIDERS).map(([value, provider]) => ({
  value: value as AiProviderId,
  label: value === "ollama-local" ? "Ollama (local)" : provider.label,
}));

const localFailure = {
  unavailable: "Ollama isn’t running on this computer.",
  "cloud-enabled": "Turn off Ollama’s cloud features and restart Ollama.",
  "unsupported-version": `Update Ollama to ${OLLAMA_MIN_VERSION} or newer.`,
};

const pickerRow = "grid grid-cols-[3.25rem_minmax(0,1fr)] items-center gap-2 text-small";
const helpLink = "self-start text-small text-accent-text underline underline-offset-2";

function ProviderConnection({ chat, connected }: { chat: AiChatContextValue; connected: boolean }) {
  const [apiKey, setApiKey] = React.useState("");
  const [endpoint, setEndpoint] = React.useState("");
  const [modelId, setModelId] = React.useState("");
  const provider = AI_CHAT_PROVIDERS[chat.provider];
  const custom = chat.provider === "custom-openai";
  const destination = chat.endpoint ?? provider.destination;
  const local = chat.provider === "ollama-local";
  const checking = chat.connection === "checking";
  const keyLink = chat.provider === "ollama-local" || chat.provider === "custom-openai" ? null : providerKeyLink[chat.provider];
  const localStatus =
    chat.connection === "unavailable" ||
    chat.connection === "cloud-enabled" ||
    chat.connection === "unsupported-version"
      ? localFailure[chat.connection]
      : null;

  return (
    <header className="flex shrink-0 flex-col gap-2 border-b border-separator px-3 py-2">
      <div className="flex min-w-0 items-center gap-1">
        <h2 className="min-w-0 flex-1 truncate text-strong">AI Chat</h2>
        {chat.toolsAvailable && (
          <span
            className="shrink-0 rounded-md bg-control px-1.5 py-0.5 text-small text-secondary"
            title="This model can use Titer tools in chat"
          >
            Tools
          </span>
        )}
        <span className={cn("text-small text-secondary", !checking && "sr-only")} role="status">
          {checking ? "Connecting…" : connected ? (chat.version ? `Ollama ${chat.version} connected` : "Connected") : null}
        </span>
        {connected && (
          <Button size="small" variant="ghost" onClick={chat.disconnect} disabled={chat.pending}>
            Disconnect
          </Button>
        )}
        <IconButton
          disabled={chat.pending || (chat.messages.length === 0 && chat.attachment === null)}
          onClick={chat.clear}
          aria-label="New chat"
          title="New chat"
        >
          <PlusIcon aria-hidden="true" />
        </IconButton>
      </div>
      <label className={pickerRow}>
        Provider
        <Select
          value={chat.provider}
          options={providerOptions}
          disabled={checking || chat.pending}
          onChange={(provider) => {
            setApiKey("");
            setEndpoint("");
            setModelId("");
            chat.selectProvider(provider);
          }}
        />
      </label>
      {connected ? (
        <>
          <label className={pickerRow}>
            Model
            <Select
              value={chat.selectedModel ?? ""}
              options={chat.models.map((value) => ({ value, label: value }))}
              placeholder="Choose a model…"
              disabled={chat.pending || chat.models.length === 0}
              onChange={(model) => chat.selectModel(model || null)}
            />
          </label>
          {chat.selectedModel !== null && modelSupportsEffort(chat.provider, chat.selectedModel) && (
            <label className={pickerRow}>
              Effort
              <Select
                value={chat.effort}
                options={AI_CHAT_EFFORTS.map((value) => ({ value, label: AI_CHAT_EFFORT_LABELS[value] }))}
                disabled={chat.pending}
                onChange={(effort) => chat.selectEffort(effort)}
              />
            </label>
          )}
          {chat.models.length === 0 && (
            <p className="text-small text-secondary">No supported text models are available.</p>
          )}
          {chat.provider === "openrouter" && chat.selectedModel === "openrouter/free" && (
            <p className="text-small text-secondary">The free router may choose a different model for each reply.</p>
          )}
          {chat.toolsModels !== null && chat.selectedModel !== null && !chat.toolsAvailable && (
            <p className="text-small text-secondary">This model can’t use tools — replies are text only.</p>
          )}
          {chat.toolsModels === null && chat.selectedModel !== null && (
            <p className="text-small text-secondary">
              Tool support couldn’t be verified for this model — replies are text only.
            </p>
          )}
          {chat.connection === "hosted" && (
            <label className="flex items-start gap-2 text-small">
              <input
                type="checkbox"
                className="mt-0.5 size-3.5 shrink-0 accent-accent focus-visible:outline-2 focus-visible:outline-accent"
                checked={chat.allowHosted}
                disabled={chat.pending}
                onChange={(event) => chat.setAllowHosted(event.target.checked)}
              />
              Allow sending messages and conversation history to {destination}. API charges and provider privacy policies apply.
            </label>
          )}
          {chat.messages.length > 0 && (
            <p className="text-small text-secondary">Switching providers opens that provider’s saved conversations.</p>
          )}
        </>
      ) : local ? (
        <>
          {localStatus && <p className="text-small text-secondary">{localStatus}</p>}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={helpLink} onClick={() => openLink("ollama-setup")}>
              Ollama setup
            </button>
            <Button disabled={checking} onClick={() => void chat.connect()}>
              Connect to local Ollama
            </Button>
          </div>
        </>
      ) : (
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const key = apiKey.trim();
            if (!key || checking || (custom && !endpoint.trim())) return;
            setApiKey("");
            void chat.connect(key, custom ? endpoint.trim() : undefined, custom ? modelId.trim() || undefined : undefined);
          }}
        >
          {custom && <>
            <label className="flex flex-col gap-1 text-small">
              Base URL
              <Input type="url" autoComplete="off" spellCheck={false} placeholder="https://api.example.com/v1/"
                value={endpoint} disabled={checking} onChange={(event) => setEndpoint(event.currentTarget.value)} />
            </label>
            <label className="flex flex-col gap-1 text-small">
              Model ID (optional)
              <Input autoComplete="off" spellCheck={false} value={modelId} disabled={checking}
                onChange={(event) => setModelId(event.currentTarget.value)} />
            </label>
          </>}
          <div className="flex gap-2">
            <Input
              aria-label={`${provider.label} API key`}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={`${provider.label} API key`}
              value={apiKey}
              disabled={checking}
              onChange={(event) => setApiKey(event.target.value)}
            />
            <Button type="submit" disabled={checking || !apiKey.trim() || (custom && !endpoint.trim())}>
              Connect
            </Button>
          </div>
          {keyLink && (
            <button type="button" className={helpLink} onClick={() => openLink(keyLink)}>
              Get an API key
            </button>
          )}
          <p className="text-small text-secondary">
            The key is saved in auth.json in this app’s data folder (owner-only file, like OpenCode/Codex) so the connection restores when you reopen Titer — no keychain prompt.
          </p>
        </form>
      )}
      {chat.warning && (
        <p role="status" className="text-small text-secondary">
          {chat.warning}
        </p>
      )}
      {chat.legacyCleanupPending && (
        <div className="flex flex-col gap-1">
          <p className="text-small text-secondary">
            An older AI key is still in your system keychain. Titer no longer uses it.
          </p>
          <button type="button" className={helpLink} onClick={() => void chat.deleteLegacyKeychainKey()}>
            Remove old key from keychain…
          </button>
        </div>
      )}
      {!connected && chat.error && (
        <>
          <p role="alert" className="text-small text-red-700 dark:text-red-400">
            {chat.error}
          </p>
          {chat.error.includes("could not be restored") && (
            <button type="button" className={helpLink} onClick={() => void chat.importLegacyKeychainKey()}>
              Import saved key from keychain…
            </button>
          )}
        </>
      )}
    </header>
  );
}
