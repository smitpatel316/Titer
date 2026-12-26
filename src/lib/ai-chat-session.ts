// One in-memory conversation per project window. Connection and consent
// belong to the selected provider; provider changes never forward old turns.
import {
  AI_CHAT_EFFORT_DEFAULT,
  AI_CHAT_PROVIDERS,
  modelSupportsEffort,
  type AiChatEffort,
  type AiProviderId,
} from "./ai-providers";
import { threadTitleFor, type AiChatThread, type AiChatThreadMeta } from "./ai-chat-threads";
import { recordAiChatProviderDay } from "./telemetry-usage";
import {
  buildChatPayload,
  canSend,
  verifyLocalOllama,
  type AiChatToolCall,
  type AiChatTransport,
  type ChatHandle,
  type ChatMessage,
  type OllamaVerification,
  type VerifyFailure,
} from "./ollama";

export type AiChatConnection = "idle" | "checking" | "local" | "hosted" | VerifyFailure;

export interface AiChatMessage {
  /** Stable id, so the assistant-ui runtime tracks a message across
   *  streaming chunks instead of seeing a new message each render. */
  id: string;
  role: "user" | "assistant";
  content: string;
  /** The reply was cut short by Stop. */
  stopped?: boolean;
  /** The turn failed (seq 752): the plain-language failure, rendered
   *  as an error entry on this message and persisted with the thread,
   *  so a reload still shows what happened. Any partial `content` and
   *  tool rows stay, marked incomplete by the entry. */
  error?: string;
  model?: string;
  /** Tool activity during this reply, in call order. Empty for a
   *  plain-text reply. A call's raw `detail` is live-only and stripped
   *  before the thread is stored. */
  toolCalls?: AiChatToolCall[];
}

export interface AiChatAttachment {
  analysisId: string;
  label: string;
  text: string;
}

export interface AiChatSnapshot {
  provider: AiProviderId;
  allowHosted: boolean;
  /** The generic provider's connected base URL, if any — the
   *  destination the consent names. Null for every other provider. */
  endpoint: string | null;
  conversationEpoch: number;
  connection: AiChatConnection;
  version: string | null;
  models: string[];
  selectedModel: string | null;
  /** The effort level for the selected model (Medium when nothing was
   *  remembered for this provider + model). Only meaningful when
   *  `effortSupported` is true — the selector is hidden otherwise and
   *  no effort is sent. */
  effort: AiChatEffort;
  /** The selected model offers an effort level (a reasoning model). */
  effortSupported: boolean;
  /** The models known to support tool calling, or null when unknown
   *  (only OpenRouter gets the live catalog check; other hosted
   *  providers report nothing). Ollama always reports its list. */
  toolsModels: string[] | null;
  /** The selected model gets the MCP tool loop this turn. */
  toolsAvailable: boolean;
  messages: AiChatMessage[];
  attachment: AiChatAttachment | null;
  pending: boolean;
  error: string | null;
  /** Sweep 173 D2: a non-fatal persistence warning (connected, but
   *  the save did not land) — shown while connected, unlike `error`. */
  warning: string | null;
  /** Sweep 173 D4: an orphaned legacy keychain key awaits explicit
   *  cleanup; the panel offers the removal button while true. */
  legacyCleanupPending: boolean;
  /** Threads for this project + provider, newest first — metadata
   *  only, never message bodies. Empty until loadThreads resolves. */
  threads: AiChatThreadMeta[];
  /** The thread the visible messages belong to, or null before the
   *  first send (an empty thread is never persisted). */
  activeThreadId: string | null;
}

export interface AiChatSessionOptions {
  /** The project the conversation belongs to; a change discards it. */
  projectKey: string;
  readPersistedModel: () => string | null;
  persistModel: (model: string | null) => void;
  /** The effort remembered for one (provider, model), or null when
   *  none was. Optional: a session without persistence always starts
   *  at Medium. Mirrors the model persistence above. */
  readPersistedEffort?: (provider: AiProviderId, model: string) => AiChatEffort | null;
  persistEffort?: (provider: AiProviderId, model: string, effort: AiChatEffort) => void;
  onChange: () => void;
}

export class AiChatSession {
  private readonly transport: AiChatTransport;
  private provider: AiProviderId = "ollama-local";
  private allowHosted = false;
  /** The base URL the generic provider connected with. Part of the
   *  connection identity: a chat must present the same endpoint it
   *  connected with, and switching providers drops it. */
  private connectedEndpoint: string | null = null;
  private restoreAttempted = false;
  private restoreCancelled = false;
  private restoredConsent: boolean | null = null;
  private conversationEpoch = 0;
  private readonly readPersistedModel: () => string | null;
  private readonly persistModel: (model: string | null) => void;
  private readonly readPersistedEffort: (provider: AiProviderId, model: string) => AiChatEffort | null;
  private readonly persistEffort: (provider: AiProviderId, model: string, effort: AiChatEffort) => void;
  private readonly onChange: () => void;

  private projectKey: string;
  private connection: AiChatConnection = "idle";
  private version: string | null = null;
  private verification: OllamaVerification | null = null;
  private models: string[] = [];
  private selectedModel: string | null = null;
  private effort: AiChatEffort = AI_CHAT_EFFORT_DEFAULT;
  private toolsModels: string[] | null = null;
  private messages: AiChatMessage[] = [];
  private attachment: AiChatAttachment | null = null;
  private pending = false;
  private error: string | null = null;
  private warning: string | null = null;
  /** Which field the standing warning is about (sweep 175 C11): a
   *  successful save of an unrelated field must not clear it. */
  private warningKind: "consent" | "model" | "connection" | "legacy" | null = null;
  private legacyCleanupPending = false;
  /** Threads for this project + provider, newest first. The session
   *  is the store of record; the backend file is the durable copy. */
  private threads: AiChatThread[] = [];
  private activeThreadId: string | null = null;
  private threadTitle: string | null = null;
  /** Saves serialize through this chain: a thread switch must never
   *  let an older save overwrite a newer one. */
  private saveQueue: Promise<void> = Promise.resolve();
  private requestSeq = 0;
  private activeRequest = 0;
  private activeHandle: ChatHandle | null = null;
  /** Stop pressed while the stream was still starting up (no handle
   *  yet): applied the moment the handle arrives. */
  private stopRequested = false;

  constructor(transport: AiChatTransport, options: AiChatSessionOptions) {
    this.transport = transport;
    this.readPersistedModel = options.readPersistedModel;
    this.persistModel = options.persistModel;
    this.readPersistedEffort = options.readPersistedEffort ?? (() => null);
    this.persistEffort = options.persistEffort ?? (() => {});
    this.onChange = options.onChange;
    this.projectKey = options.projectKey;
  }

  private messageSeq = 0;

  private nextMessage(role: "user" | "assistant"): AiChatMessage {
    return { id: `msg-${++this.messageSeq}`, role, content: "" };
  }

  getSnapshot(): AiChatSnapshot {
    return {
      provider: this.provider,
      allowHosted: this.allowHosted,
      endpoint: this.connectedEndpoint,
      conversationEpoch: this.conversationEpoch,
      connection: this.connection,
      version: this.version,
      models: [...this.models],
      selectedModel: this.selectedModel,
      effort: this.effort,
      effortSupported:
        this.selectedModel !== null && modelSupportsEffort(this.provider, this.selectedModel),
      toolsModels: this.toolsModels === null ? null : [...this.toolsModels],
      toolsAvailable:
        this.selectedModel !== null &&
        this.toolsModels !== null &&
        this.toolsModels.includes(this.selectedModel),
      // The current array, not copies: the session replaces message
      // objects (never mutates them) on every chunk, so the runtime's
      // identity-based converter cache sees each new object and
      // re-converts it — a copy per snapshot would break that too.
      // The session is the only writer; readers treat messages as
      // read-only.
      messages: this.messages,
      attachment: this.attachment ? { ...this.attachment } : null,
      pending: this.pending,
      error: this.error,
      warning: this.warning,
      legacyCleanupPending: this.legacyCleanupPending,
      threads: this.threads.map((thread) => ({
        id: thread.id,
        title: thread.title,
        updatedAt: thread.updatedAt,
      })),
      activeThreadId: this.activeThreadId,
    };
  }

  /** Load this project + provider's threads from storage. Idempotent
   *  per scope: a load that resolves after the scope moved is dropped.
   *  Activates the most recently updated thread with messages, if any;
   *  an empty list leaves a fresh (unpersisted) thread. Best-effort:
   *  a failed list reads as "no history". */
  async loadThreads(): Promise<void> {
    const key = this.projectKey;
    const provider = this.provider;
    let threads: AiChatThread[];
    try {
      threads = await this.transport.listThreads(key, provider);
    } catch (err) {
      console.warn("[titer/ai-chat] failed to load threads:", err);
      threads = [];
    }
    if (key !== this.projectKey || provider !== this.provider) return;
    this.threads = [...threads].sort((a, b) => b.updatedAt - a.updatedAt);
    const latest = this.threads.find((thread) => thread.messages.length > 0);
    if (latest !== undefined && this.messages.length === 0 && !this.pending) {
      this.activateThread(latest);
    }
    this.onChange();
  }

  /** Start a fresh thread. The old one stays in the list. Consent
   *  resets, as it does on Clear today: a new conversation asks again. */
  newThread(): void {
    this.persistCurrentThread();
    this.discardConversation();
    this.activeThreadId = null;
    this.threadTitle = null;
    this.onChange();
  }

  /** Switch to a stored thread. A no-op for an unknown id, or while a
   *  reply is in flight (its chunks belong to the open thread).
   *  Consent carries across threads: same provider, same session. */
  switchThread(id: string): void {
    if (id === this.activeThreadId || this.pending) return;
    const thread = this.threads.find((t) => t.id === id);
    if (thread === undefined) return;
    const consent = this.allowHosted;
    this.persistCurrentThread();
    this.discardConversation();
    this.activateThread(thread);
    this.allowHosted = consent;
    this.onChange();
  }

  /** Rename a thread in the list. A no-op for an unknown id or a
   *  blank title. */
  renameThread(id: string, title: string): void {
    const trimmed = title.trim();
    if (trimmed.length === 0) return;
    const thread = this.threads.find((t) => t.id === id);
    if (thread === undefined) return;
    const renamed: AiChatThread = { ...thread, title: trimmed.slice(0, 200) };
    this.upsertThreadList(renamed);
    if (id === this.activeThreadId) this.threadTitle = renamed.title;
    this.saveQueue = this.saveQueue
      .then(() => this.transport.saveThread(renamed))
      .then(() => undefined)
      .catch((err) => {
        console.warn("[titer/ai-chat] thread storage error:", err);
      });
    this.onChange();
  }

  /** Delete a thread. Deleting the visible thread starts a fresh one.
   *  The delete waits behind queued saves: a save for this thread
   *  still in flight must land first, or it would resurrect the
   *  thread in the file after the delete. */
  async deleteThread(id: string): Promise<void> {
    const pending = this.saveQueue.then(() => this.transport.deleteThread(id));
    this.saveQueue = pending.then(() => undefined).catch(() => undefined);
    let deleted: boolean;
    try {
      deleted = await pending;
    } catch (err) {
      console.warn("[titer/ai-chat] failed to delete thread", id, err);
      this.error = "Could not delete the conversation.";
      this.onChange();
      return;
    }
    // A failed on-disk delete must not drop the thread from the list:
    // it would silently resurrect on the next loadThreads.
    // (Sweep-85.)
    if (!deleted) {
      this.error = "Could not delete the conversation.";
      this.onChange();
      return;
    }
    this.error = null;
    this.threads = this.threads.filter((t) => t.id !== id);
    if (id === this.activeThreadId) {
      this.discardConversation();
      this.activeThreadId = null;
      this.threadTitle = null;
    }
    this.onChange();
  }

  /** Regenerate the last reply: drop the trailing assistant message
   *  and re-run the last user turn. A no-op while a reply is in
   *  flight or with no user message to regenerate from. */
  async reload(): Promise<void> {
    if (this.pending) return;
    const lastUserIndex = this.messages.map((m) => m.role).lastIndexOf("user");
    if (lastUserIndex === -1) return;
    // The trailing assistant reply is dropped inside startTurn, after
    // the ready gate passes — slicing here would lose the reply when
    // the turn cannot run (disconnected) and only an error is left.
    // (Sweep-85.)
    await this.startTurn(this.messages[lastUserIndex].content, false);
  }

  /** The thread the visible messages belong to, as a storable record.
   *  Null before the first send — an empty thread is never persisted. */
  private currentThreadSnapshot(): AiChatThread | null {
    if (this.messages.length === 0 || this.activeThreadId === null) return null;
    const existing = this.threads.find((t) => t.id === this.activeThreadId);
    return {
      id: this.activeThreadId,
      title: this.threadTitle ?? threadTitleFor(this.messages.find((m) => m.role === "user")?.content ?? ""),
      projectKey: this.projectKey,
      provider: this.provider,
      model: this.selectedModel,
      createdAt: existing?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      // A copy: the session replaces this array on every chunk, and
      // the queued save must keep the turn it was taken from. Raw
      // tool `detail` is stripped here — the persisted transcript is
      // unchanged by the expandable rows (seq 763); restored rows
      // expand to their stored result summary instead.
      messages: this.messages.map((message) =>
        message.toolCalls?.some((call) => call.detail !== undefined)
          ? {
              ...message,
              toolCalls: message.toolCalls.map(({ detail: _detail, ...call }) => call),
            }
          : message,
      ),
    };
  }

  /** A tool call left mid-flight ("running" or "awaiting-confirmation")
   *  has no live turn to finish it: on a stored thread its Run/Cancel
   *  buttons are dead (confirmTool no-ops with no pending turn) and a
   *  "running" row spins forever. Normalize both to a terminal error,
   *  so a stopped or restored thread shows the outcome instead.
   *  (Sweep-85.) */
  private normalizeToolCalls(messages: AiChatMessage[]): AiChatMessage[] {
    return messages.map((message) => {
      if ((message.toolCalls?.length ?? 0) === 0) return message;
      const toolCalls = message.toolCalls!.map((call) =>
        call.status === "done" || call.status === "error"
          ? call.confirmDeadlineAt === undefined
            ? call
            : { ...call, confirmDeadlineAt: undefined }
          : {
              ...call,
              status: "error" as const,
              resultSummary: call.resultSummary ?? "Stopped",
              confirmDeadlineAt: undefined,
            },
      );
      return { ...message, toolCalls };
    });
  }

  /** Queue a save of the current thread. Fire-and-forget by design
   *  (storage is best-effort); the queue keeps saves ordered. */
  private persistCurrentThread(): void {
    // Normalize first: the live messages stop showing dead Run/Cancel
    // buttons the moment the turn ends, and the stored copy is clean.
    this.messages = this.normalizeToolCalls(this.messages);
    const snapshot = this.currentThreadSnapshot();
    if (snapshot === null) return;
    this.saveQueue = this.saveQueue
      .then(() => this.transport.saveThread(snapshot))
      .then(() => undefined)
      .catch((err) => {
        console.warn("[titer/ai-chat] thread storage error:", err);
      });
    // The list shows the thread immediately, even before the write lands.
    this.upsertThreadList(snapshot);
  }

  private upsertThreadList(thread: AiChatThread): void {
    const copy: AiChatThread = { ...thread, messages: [...thread.messages] };
    const index = this.threads.findIndex((t) => t.id === thread.id);
    const rest = index === -1 ? this.threads : [...this.threads.slice(0, index), ...this.threads.slice(index + 1)];
    this.threads = [copy, ...rest].sort((a, b) => b.updatedAt - a.updatedAt);
  }

  /** Make a stored thread the visible conversation. */
  private activateThread(thread: AiChatThread): void {
    // Threads stored before the sweep-85 fix may still carry a
    // mid-flight tool call; normalize on restore so its buttons never
    // come back dead.
    this.messages = this.normalizeToolCalls([...thread.messages]);
    this.activeThreadId = thread.id;
    this.threadTitle = thread.title;
    this.attachment = null;
    this.resyncMessageSeq();
  }

  /** Message ids stay unique across restores: the next new message
   *  must not reuse an id the restored thread already carries. */
  private resyncMessageSeq(): void {
    for (const message of this.messages) {
      const match = /^msg-(\d+)$/.exec(message.id);
      if (match !== null) this.messageSeq = Math.max(this.messageSeq, Number(match[1]));
    }
  }

  /** The project changed (or the window opened a different one): the
   *  conversation and the attachment go with the old project. Any reply
   *  still in flight is abandoned — its chunks fail the project check
   *  and are dropped, never shown. */
  setProjectKey(key: string): void {
    if (key === this.projectKey) return;
    this.persistCurrentThread();
    this.projectKey = key;
    this.discardConversation();
    this.activeThreadId = null;
    this.threadTitle = null;
    this.threads = [];
    if (this.connection === "hosted" && this.restoredConsent !== null) {
      this.allowHosted = this.restoredConsent;
    }
    void this.loadThreads();
    this.onChange();
  }

  /** The effort for the current (provider, model): the remembered
   *  level, or Medium when none was stored. Runs whenever the model
   *  changes, so each model keeps its own level. */
  private resolveEffort(): void {
    this.effort =
      this.selectedModel !== null
        ? (this.readPersistedEffort(this.provider, this.selectedModel) ?? AI_CHAT_EFFORT_DEFAULT)
        : AI_CHAT_EFFORT_DEFAULT;
  }

  selectProvider(provider: AiProviderId): void {
    if (provider === this.provider || this.connection === "checking") return;
    this.disconnect();
    this.provider = provider;
    this.resolveEffort();
    // A new provider starts a fresh thread: provider changes never
    // forward old turns. The old thread is saved, and the new
    // provider's threads load below.
    this.messages = [];
    this.attachment = null;
    this.activeThreadId = null;
    this.threadTitle = null;
    this.threads = [];
    this.conversationEpoch++;
    void this.loadThreads();
    this.onChange();
  }

  disconnect(): void {
    if (this.connection === "checking") return;
    // The old error goes with the old connection: a failed turn's
    // banner must not survive under a disconnected header, or follow
    // a provider switch (selectProvider disconnects first). Cleared
    // synchronously here so the async disconnectHosted failure below
    // can still set its own error afterwards. (Sweep-85.)
    this.error = null;
    this.warning = null;
    this.warningKind = null;
    this.restoreCancelled = true;
    if (this.provider !== "ollama-local") {
      void this.transport
        .disconnectHosted(this.provider)
        .then(() => this.refreshLegacyCleanup())
        .catch(() => {
          this.error = "Could not remove the saved connection.";
          this.onChange();
        });
    }
    this.connectedEndpoint = null;
    this.restoredConsent = null;
    this.toolsModels = null;
    // The conversation stays visible: it is a stored thread now.
    // A reply in flight is stopped first, its partial reply kept and
    // marked stopped, exactly as Stop does.
    if (this.pending) {
      const last = this.messages[this.messages.length - 1];
      if (last?.role === "assistant") {
        this.messages = [...this.messages.slice(0, -1), { ...last, stopped: true }];
      }
    }
    this.resetTurnState();
    this.persistCurrentThread();
    // Consent resets on disconnect, as it does today: a reconnect
    // asks again before anything is sent.
    this.allowHosted = false;
    this.connection = "idle";
    this.version = null;
    this.verification = null;
    this.models = [];
    this.selectedModel = null;
    this.effort = AI_CHAT_EFFORT_DEFAULT;
    this.onChange();
  }

  /** Stop any reply in flight and clear the turn state, without
   *  touching the messages (disconnect keeps the visible thread). */
  private resetTurnState(): void {
    const handle = this.activeHandle;
    this.activeRequest = 0;
    this.activeHandle = null;
    this.pending = false;
    this.stopRequested = false;
    handle?.stop();
  }

  /** Sweep 173 D2: a consent/model change that did not persist
   *  warns instead of silently reverting on the next launch. */
  private notePersistence(saved: boolean | void, kind: "consent" | "model"): void {
    if (saved === false) {
      this.warning =
        "That change could not be saved — it may not restore when you reopen Titer.";
      this.warningKind = kind;
    } else if (this.warningKind === kind) {
      // Only the same field's successful save clears its warning.
      this.warning = null;
      this.warningKind = null;
    }
    this.onChange();
  }

  /** Sweep 173 D4: refresh the orphaned-keychain-key tombstone
   *  state (file check only in the backend — never prompts). */
  private async refreshLegacyCleanup(): Promise<void> {
    if (!this.transport.legacyKeychainCleanupPending) return;
    try {
      const pending = await this.transport.legacyKeychainCleanupPending();
      if (pending !== this.legacyCleanupPending) {
        this.legacyCleanupPending = pending;
        this.onChange();
      }
    } catch { /* best-effort: the button simply stays as it was */ }
  }

  /** Explicit removal of the orphaned legacy keychain key. */
  async deleteLegacyKeychainKey(): Promise<void> {
    if (!this.transport.deleteLegacyKeychainKey) return;
    try {
      if (await this.transport.deleteLegacyKeychainKey()) {
        this.legacyCleanupPending = false;
        if (this.warningKind === "legacy") {
          this.warning = null;
          this.warningKind = null;
        }
      } else {
        this.warning = "The old keychain key could not be removed.";
        this.warningKind = "legacy";
      }
    } catch {
      this.warning = "The old keychain key could not be removed.";
      this.warningKind = "legacy";
    }
    this.onChange();
  }

  setAllowHosted(allowed: boolean): void {
    if (this.connection !== "hosted" || this.pending) return;
    this.allowHosted = allowed;
    if (this.restoredConsent !== null) this.restoredConsent = allowed;
    void this.transport
      .setHostedConsent(allowed)
      .then((saved) => this.notePersistence(saved, "consent"))
      .catch(() => this.notePersistence(false, "consent"));
    this.onChange();
  }

  /** Restore destination, consent and the selected model without giving the webview the API key. */
  async restoreHosted(): Promise<void> {
    if (this.restoreAttempted || this.restoreCancelled || this.connection !== "idle") return;
    this.restoreAttempted = true;
    void this.refreshLegacyCleanup();
    try {
      const saved = await this.transport.restoreHosted();
      if (saved === null || this.restoreCancelled || this.connection !== "idle") return;
      this.provider = saved.provider;
      this.connectedEndpoint = saved.endpoint;
      this.models = [...saved.models];
      this.selectedModel = saved.model !== null && saved.models.includes(saved.model) ? saved.model : null;
      this.resolveEffort();
      this.toolsModels = saved.toolsModels;
      this.allowHosted = saved.allowHosted;
      this.restoredConsent = saved.allowHosted;
      this.connection = "hosted";
      this.error = null;
      this.onChange();
    } catch {
      // A stored connection whose key cannot be read (2.0.37 Lane E)
      // must not silently revert to the connect form: say the saved
      // connection could not be restored so reconnecting reads as a
      // repair, not a fresh setup. Fixed text — raw transport errors
      // may include credential material.
      if (!this.restoreCancelled && this.connection === "idle") {
        this.error = "Your saved AI connection could not be restored. Reconnect to continue.";
        this.onChange();
      }
    }
  }

  /** Explicit import of a legacy keychain key (user clicked; the
   *  macOS prompt, if any, is expected here and nowhere else). */
  async importLegacyKeychainKey(): Promise<void> {
    if (!this.transport.importLegacyKeychainKey) return;
    // Sweep 173 D3: every outcome says why — the old bool left the
    // button a silent no-op in exactly the states it was offered.
    const reasons: Record<string, string> = {
      already_configured: "A saved connection already exists, so there is nothing to import.",
      no_legacy_record: "No older saved connection was found to import from.",
      legacy_malformed: "The older saved connection is damaged and cannot be imported — reconnect instead.",
      legacy_key_invalid: "The older saved key is not usable — reconnect instead.",
      keychain_key_missing: "No key was found in the keychain (it may have been removed, or access was refused) — reconnect instead.",
      keychain_key_invalid: "The keychain key is not usable — reconnect instead.",
      key_mismatch: "The keychain key does not match the older saved connection — reconnect instead.",
      save_failed: "The imported connection could not be saved — check disk space and try again.",
      app_data_unavailable: "Titer could not reach its data folder to save the imported connection.",
    };
    try {
      const result = await this.transport.importLegacyKeychainKey();
      const imported = typeof result === "boolean" ? result : result.imported;
      if (imported) {
        this.restoreAttempted = false;
        this.error = null;
        await this.restoreHosted();
        await this.refreshLegacyCleanup();
      } else {
        const reason = typeof result === "boolean" ? "" : (reasons[result.reason] ?? "");
        this.error =
          "Your saved AI connection could not be restored." +
          (reason ? ` ${reason}` : " Reconnect to continue.");
        this.onChange();
      }
    } catch {
      this.error = "Your saved AI connection could not be restored. The import could not run — reconnect to continue.";
      this.onChange();
    }
  }

  async connect(apiKey?: string, endpoint?: string, requestedModel?: string): Promise<void> {
    if (this.connection === "checking" || this.pending) return;
    this.restoreCancelled = true;
    this.connection = "checking";
    this.error = null;
    this.onChange();
    if (this.provider !== "ollama-local") {
      try {
        const connected = await this.transport.connectHosted(this.provider, apiKey ?? "", endpoint, requestedModel);
        this.models = connected.models;
        this.connectedEndpoint = connected.endpoint;
        this.selectedModel = connected.model;
        this.resolveEffort();
        this.toolsModels = connected.toolsModels;
        this.connection = "hosted";
        // Sweep 173 D2: the form promised the key is saved; say so
        // plainly when it was not. Sweep 176 D9: a clean reconnect
        // clears only a connection warning — a standing consent /
        // model / legacy warning is about another field and stays
        // (the sweep 175 C11 cross-field rule).
        if (connected.persisted === false) {
          this.warning =
            "Connected, but Titer could not save this connection — it will not restore when you reopen Titer.";
          this.warningKind = "connection";
        } else if (this.warningKind === null || this.warningKind === "connection") {
          this.warning = null;
          this.warningKind = null;
        }
        void this.refreshLegacyCleanup();
      } catch {
        // Raw transport errors may include credential material.
        this.models = [];
        this.connectedEndpoint = null;
        this.selectedModel = null;
        this.toolsModels = null;
        this.connection = "idle";
        this.error = "Could not connect. Check the provider API key, API access, and connection.";
      }
      this.onChange();
      return;
    }
    const verification = await verifyLocalOllama(this.transport);
    this.verification = verification;
    if (!verification.ok) {
      this.connection = verification.reason;
      this.version = null;
      this.models = [];
      this.selectedModel = null;
      this.toolsModels = null;
      this.onChange();
      return;
    }
    this.connection = "local";
    this.version = verification.version;
    this.models = verification.models;
    this.toolsModels = verification.toolsModels;
    const remembered = this.readPersistedModel();
    this.selectedModel = remembered !== null && verification.models.includes(remembered) ? remembered : null;
    this.resolveEffort();
    this.onChange();
  }

  selectModel(name: string | null): void {
    if (this.pending || (name !== null && !this.models.includes(name))) return;
    this.selectedModel = name;
    this.resolveEffort();
    if (this.provider === "ollama-local") this.persistModel(name);
    else
      void this.transport
        .setHostedModel(name)
        .then((saved) => this.notePersistence(saved, "model"))
        .catch(() => this.notePersistence(false, "model"));
    this.onChange();
  }

  /** The Effort selector's choice: only for a model that offers an
   *  effort level, and remembered per (provider, model). */
  selectEffort(effort: AiChatEffort): void {
    if (this.pending || this.selectedModel === null) return;
    if (!modelSupportsEffort(this.provider, this.selectedModel)) return;
    this.effort = effort;
    this.persistEffort(this.provider, this.selectedModel, effort);
    this.onChange();
  }

  includeAttachment(attachment: AiChatAttachment): void {
    this.attachment = { ...attachment };
    this.onChange();
  }

  removeAttachment(): void {
    this.attachment = null;
    this.onChange();
  }

  /** Send a turn. Blocked — with no traffic — unless the daemon verified
   *  local, the model is still installed, the text is non-empty, and no
   *  reply is in flight. */
  async send(text: string): Promise<void> {
    if (this.pending) return;
    await this.startTurn(text, true);
  }

  /** Run one turn: the ready gate, the payload, then the stream.
   *  `appendUser` is true for a fresh send (the user message is
   *  appended) and false for a reload (it is already the last message
   *  and is re-run in place, never duplicated). */
  private async startTurn(text: string, appendUser: boolean): Promise<void> {
    const verification = this.verification;
    const model = this.selectedModel;
    const hosted = this.provider !== "ollama-local";
    const ready = hosted
      ? this.connection === "hosted" &&
        this.allowHosted &&
        model !== null &&
        this.models.includes(model) &&
        text.trim().length > 0
      : verification !== null && canSend(verification, model, text, this.pending);
    if (!ready || model === null) {
      this.error = hosted
        ? `Connect and allow sending to ${this.connectedEndpoint ?? AI_CHAT_PROVIDERS[this.provider].destination} first.`
        : "Connect to local Ollama and choose a model first.";
      this.onChange();
      return;
    }
    if (!appendUser) {
      // A reload re-runs the last user turn: drop the trailing
      // assistant reply now that the turn is known to run, so a
      // not-ready reload never loses it. (Sweep-85.)
      const lastUserIndex = this.messages.map((m) => m.role).lastIndexOf("user");
      if (lastUserIndex === -1) return;
      this.messages = this.messages.slice(0, lastUserIndex + 1);
    }
    // For a reload the last message IS the user turn being re-run, so
    // it leaves the history (it goes back in as the new turn's text).
    const historySource = appendUser ? this.messages : this.messages.slice(0, -1);
    const history: ChatMessage[] = historySource
      .map((message) => {
        // A tool-call-only reply has no text: the filter below would
        // drop the whole turn, and the next request would hide that
        // tools ran. Rebuild the turn from its activity rows — tool,
        // summary, outcome — as bracketed assistant text instead.
        if (message.content.length === 0 && (message.toolCalls?.length ?? 0) > 0) {
          const record = this.toolCallRecord(message.toolCalls ?? []);
          return {
            role: message.role,
            content: message.error ? `${record} [The reply then failed: ${message.error}]` : record,
          };
        }
        if (message.error) {
          // A failed turn stays visible to the model as what it was —
          // partial text (or nothing) plus the failure — never as a
          // completed reply.
          return {
            role: message.role,
            content:
              message.content.length > 0
                ? `${message.content}\n\n[This reply was interrupted before it finished: ${message.error}]`
                : `[The previous reply failed: ${message.error}]`,
          };
        }
        return { role: message.role, content: message.content };
      })
      .filter((message) => message.content.length > 0);
    // Anonymous usage telemetry (Plane 10, Lane B): the turn is
    // actually running — mark a distinct chat day for this provider's
    // coarse class. Only the class is recorded, never the model,
    // prompts, or responses; consent-gated and fail-silent.
    recordAiChatProviderDay(this.provider);
    const payload = buildChatPayload(model, history, text, this.attachment?.text ?? null, this.provider);
    this.attachment = null;
    const seq = ++this.requestSeq;
    const key = this.projectKey;
    this.activeRequest = seq;
    this.pending = true;
    this.error = null;
    const assistantMessage: AiChatMessage = { ...this.nextMessage("assistant"), model, toolCalls: [] };
    if (appendUser) {
      // The thread starts with its first user message: id + title now,
      // so the turn that follows is saved under it.
      if (this.activeThreadId === null) {
        this.activeThreadId = crypto.randomUUID();
        this.threadTitle = threadTitleFor(text);
      }
      const userMessage = this.nextMessage("user");
      userMessage.content = text;
      this.messages = [...this.messages, userMessage, assistantMessage];
    } else {
      this.messages = [...this.messages, assistantMessage];
    }
    this.onChange();
    let handle: ChatHandle;
    try {
      // The effort rides only when the model offers it — a
      // non-reasoning model never sees the parameter.
      const effort =
        this.selectedModel !== null && modelSupportsEffort(this.provider, this.selectedModel)
          ? this.effort
          : undefined;
      handle = await this.transport.chat(
        this.provider,
        model,
        payload.messages,
        {
          onChunk: (chunk) => {
            if (!this.isCurrent(seq, key)) return;
            const last = this.messages[this.messages.length - 1];
            if (last?.role === "assistant") {
              // A NEW object, not a mutation: assistant-ui's external-store
              // converter caches by message identity, so a mutated object
              // would keep rendering its first-converted content and the
              // reply would only appear when the stream ends.
              this.messages = [...this.messages.slice(0, -1), { ...last, content: last.content + chunk }];
              this.onChange();
            }
          },
          onToolCall: (event) => {
            if (!this.isCurrent(seq, key)) return;
            this.updateToolCalls((calls) => {
              const next = calls.filter((call) => call.id !== event.id);
              next.push({ id: event.id, name: event.name, summary: event.summary, status: "running" });
              return next;
            });
          },
          onToolResult: (event) => {
            if (!this.isCurrent(seq, key)) return;
            this.updateToolCalls((calls) =>
              calls.map((call) =>
                call.id === event.id
                  ? {
                      ...call,
                      status: event.ok ? "done" : "error",
                      resultSummary: event.summary,
                      detail: event.detail ?? undefined,
                      confirmDeadlineAt: undefined,
                    }
                  : call,
              ),
            );
          },
          onToolConfirm: (event) => {
            if (!this.isCurrent(seq, key)) return;
            // Stamp the backend's answer deadline (seq 691) so the
            // confirm row can count it down instead of silently
            // timing out into a "declined" the user never made.
            const confirmDeadlineAt = Date.now() + (event.timeout_secs ?? 60) * 1000;
            this.updateToolCalls((calls) =>
              calls.map((call) =>
                call.id === event.id
                  ? { ...call, status: "awaiting-confirmation", confirmDeadlineAt }
                  : call,
              ),
            );
          },
          onDone: () => {
            if (!this.isCurrent(seq, key)) return;
            const last = this.messages[this.messages.length - 1];
            if (last?.role === "assistant" && last.content === "") {
              // The turn finished without a reply — an empty provider
              // reply, or a final round after tool activity that came
              // back with no text (seq 752: tool rows alone looked
              // like a silently dead conversation). Tool activity is
              // not an answer: surface it as the error it is, keeping
              // the tool rows. (The backend returns the same verdict
              // for its own empty final rounds; this covers transports
              // that finish without content.)
              this.finishRequest(
                seq,
                (last.toolCalls?.length ?? 0) > 0
                  ? "The provider finished without a reply after using tools. Try again, or switch models."
                  : "The provider returned an empty reply. Try again, or switch models.",
              );
              return;
            }
            this.finishRequest(seq, null);
          },
          onError: (message) => {
            if (!this.isCurrent(seq, key)) return;
            this.finishRequest(seq, message);
          },
          onCancelled: () => {
            if (!this.isCurrent(seq, key)) return;
            const last = this.messages[this.messages.length - 1];
            if (last?.role === "assistant") {
              this.messages = [...this.messages.slice(0, -1), { ...last, stopped: true }];
            }
            this.finishRequest(seq, null);
          },
        },
        hosted && this.allowHosted,
        this.connectedEndpoint ?? undefined,
        effort,
      );
    } catch {
      // The transport failed before the stream started. The turn stays
      // in the transcript as an error entry (seq 752) — deleting it
      // left the user message hanging with only a transient banner.
      // Fixed text: raw transport errors may carry credential material.
      if (this.isCurrent(seq, key)) {
        this.finishRequest(
          seq,
          hosted ? "The provider could not be reached." : "The local model could not be reached.",
        );
      }
      return;
    }
    if (!this.isCurrent(seq, key)) {
      // Cleared or switched projects while the stream was starting:
      // abandon it instead of leaving a stale handle behind.
      handle.stop();
      return;
    }
    this.activeHandle = handle;
    if (this.stopRequested) {
      this.stopRequested = false;
      this.stop();
    }
  }

  /** Answer a gated tool call in the reply in flight: true runs it,
   *  false declines it. The backend waits on this answer; a decision
   *  after the wait ended is a no-op there. */
  confirmTool(toolCallId: string, approved: boolean): void {
    if (!this.pending || !this.activeHandle) return;
    this.activeHandle.confirmTool(toolCallId, approved);
  }

  /** Stop the reply in flight. The partial reply stays, marked stopped. */
  stop(): void {
    if (!this.pending) return;
    if (!this.activeHandle) {
      this.stopRequested = true;
      return;
    }
    this.activeHandle.stop();
  }

  /** Clear the conversation: start a fresh thread. The attachment goes
   *  with it — an included snapshot is part of the conversation it was
   *  sent in — and the old thread stays in the list; clearing deletes
   *  nothing. */
  clear(): void {
    this.newThread();
  }

  private discardConversation(): void {
    const handle = this.activeHandle;
    this.conversationEpoch++;
    this.activeRequest = 0;
    this.activeHandle = null;
    this.pending = false;
    this.stopRequested = false;
    this.messages = [];
    this.attachment = null;
    this.allowHosted = false;
    this.error = null;
    handle?.stop();
  }

  private isCurrent(seq: number, key: string): boolean {
    return seq === this.activeRequest && key === this.projectKey;
  }

  /** A text record of a tool-call-only reply, for the next turn's
   *  history: what ran and how it ended, from the activity rows. A
   *  lossy paraphrase, not the structured tool history — that needs
   *  the backend to own the transcript — but ordinary non-empty
   *  assistant text, so every provider accepts it and the model sees
   *  its prior tool use instead of a dropped turn. */
  private toolCallRecord(calls: AiChatToolCall[]): string {
    const rows = calls.map((call) => {
      const outcome = call.resultSummary === undefined ? "" : `: ${call.resultSummary}`;
      return `${call.name} — ${call.summary} (${call.status}${outcome})`;
    });
    return `[Used tools: ${rows.join("; ")}]`;
  }

  /** Replace the last assistant message's tool calls with the result of
   *  `update` — a NEW message object, never a mutation, for the same
   *  assistant-ui identity reason as the text chunks. */
  private updateToolCalls(update: (calls: AiChatToolCall[]) => AiChatToolCall[]): void {
    const last = this.messages[this.messages.length - 1];
    if (last?.role !== "assistant") return;
    this.messages = [...this.messages.slice(0, -1), { ...last, toolCalls: update(last.toolCalls ?? []) }];
    this.onChange();
  }

  private finishRequest(seq: number, error: string | null): void {
    if (seq !== this.activeRequest) return;
    this.activeRequest = 0;
    this.pending = false;
    this.activeHandle = null;
    this.stopRequested = false;
    if (error !== null) {
      // The failure lands ON the assistant message as a visible,
      // persisted error entry (seq 752): partial text and tool rows
      // stay, marked incomplete by the entry, and a reload shows the
      // failure instead of a vanished turn. The snapshot error stays
      // set for the banner path; the panel dedupes the two.
      const last = this.messages[this.messages.length - 1];
      if (last?.role === "assistant") {
        this.messages = [...this.messages.slice(0, -1), { ...last, error }];
      }
      this.error = error;
    }
    // The thread is stored now that its latest turn is complete,
    // error entry included.
    this.persistCurrentThread();
    this.onChange();
  }
}
