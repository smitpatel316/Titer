// One in-memory conversation per project window. Connection and consent
// belong to the selected provider; provider changes never forward old turns.
import { AI_CHAT_PROVIDERS, type AiProviderId } from "./ai-providers";
import {
  buildChatPayload,
  canSend,
  verifyLocalOllama,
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
  model?: string;
}

export interface AiChatAttachment {
  analysisId: string;
  label: string;
  text: string;
}

export interface AiChatSnapshot {
  provider: AiProviderId;
  allowHosted: boolean;
  conversationEpoch: number;
  connection: AiChatConnection;
  version: string | null;
  models: string[];
  selectedModel: string | null;
  messages: AiChatMessage[];
  attachment: AiChatAttachment | null;
  pending: boolean;
  error: string | null;
}

export interface AiChatSessionOptions {
  /** The project the conversation belongs to; a change discards it. */
  projectKey: string;
  readPersistedModel: () => string | null;
  persistModel: (model: string | null) => void;
  onChange: () => void;
}

export class AiChatSession {
  private readonly transport: AiChatTransport;
  private provider: AiProviderId = "ollama-local";
  private allowHosted = false;
  private conversationEpoch = 0;
  private readonly readPersistedModel: () => string | null;
  private readonly persistModel: (model: string | null) => void;
  private readonly onChange: () => void;

  private projectKey: string;
  private connection: AiChatConnection = "idle";
  private version: string | null = null;
  private verification: OllamaVerification | null = null;
  private models: string[] = [];
  private selectedModel: string | null = null;
  private messages: AiChatMessage[] = [];
  private attachment: AiChatAttachment | null = null;
  private pending = false;
  private error: string | null = null;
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
      conversationEpoch: this.conversationEpoch,
      connection: this.connection,
      version: this.version,
      models: [...this.models],
      selectedModel: this.selectedModel,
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
    };
  }

  /** The project changed (or the window opened a different one): the
   *  conversation and the attachment go with the old project. Any reply
   *  still in flight is abandoned — its chunks fail the project check
   *  and are dropped, never shown. */
  setProjectKey(key: string): void {
    if (key === this.projectKey) return;
    this.projectKey = key;
    this.discardConversation();
    // A project change discards the conversation — and with it the
    // in-memory consent. But consent restored from secure storage
    // belongs to the stored connection, not the old conversation, so
    // it comes back with the connection; without this, opening the
    // project on launch would wipe the restored consent state. A
    // later toggle overwrites `restoredConsent`, and disconnect clears
    // it, so this never resurrects a revoked choice.
    if (this.connection === "hosted" && this.restoredConsent !== null) {
      this.allowHosted = this.restoredConsent;
    }
    this.onChange();
  }

  selectProvider(provider: AiProviderId): void {
    if (provider === this.provider || this.connection === "checking") return;
    this.disconnect();
    this.provider = provider;
    this.onChange();
  }

  disconnect(): void {
    if (this.connection === "checking") return;
    if (this.provider !== "ollama-local") {
      void this.transport.disconnectHosted(this.provider).catch(() => {
        this.error = "Could not disconnect. Close this project window to clear the connection.";
        this.onChange();
      });
    }
    this.discardConversation();
    this.connection = "idle";
    this.version = null;
    this.verification = null;
    this.models = [];
    this.selectedModel = null;
    this.restoredConsent = null;
    this.onChange();
  }

  setAllowHosted(allowed: boolean): void {
    if (this.connection !== "hosted" || this.pending) return;
    this.allowHosted = allowed;
    // A user toggle supersedes the restored value — but only when
    // there is one: if consent was restored from secure storage, the
    // toggle updates that stored choice (so a later project change
    // re-applies the latest choice for the restored connection); if
    // consent was only ever granted in this session, there is nothing
    // to carry over and the project change drops it.
    if (this.restoredConsent !== null) this.restoredConsent = allowed;
    // Persist the choice so a relaunch restores the same consent
    // state; the in-memory flag still gates every send, so a refused
    // store only means the choice will not survive a restart.
    void this.transport.setHostedConsent(allowed).catch(() => undefined);
    this.onChange();
  }

  /** Restore a hosted connection stored by an earlier session (2.0.18):
   *  the backend re-seats the key from secure storage and reports
   *  provider, models, model and consent — the key itself never comes
   *  back. A no-op when nothing is stored, when a connection is
   *  already live, or when restore already ran (StrictMode mounts
   *  twice). History stays empty: only the connection restores. */
  private restoreAttempted = false;
  /** Consent as restored from secure storage, if any. Kept apart from
   *  `allowHosted` so a project change — which discards the
   *  conversation and its in-memory consent — can re-apply the stored
   *  choice instead of silently dropping it. */
  private restoredConsent: boolean | null = null;

  async restoreHosted(): Promise<void> {
    if (this.restoreAttempted || this.connection !== "idle" || this.pending) return;
    this.restoreAttempted = true;
    let restored;
    try {
      restored = await this.transport.restoreHosted();
    } catch {
      return;
    }
    if (restored === null || this.connection !== "idle") return;
    this.provider = restored.provider;
    this.models = [...restored.models];
    this.selectedModel =
      restored.model !== null && restored.models.includes(restored.model) ? restored.model : null;
    this.allowHosted = restored.allowHosted;
    this.restoredConsent = restored.allowHosted;
    this.connection = "hosted";
    this.error = null;
    this.onChange();
  }

  async connect(apiKey?: string): Promise<void> {
    if (this.connection === "checking" || this.pending) return;
    this.connection = "checking";
    this.error = null;
    this.onChange();
    if (this.provider !== "ollama-local") {
      try {
        this.models = await this.transport.connectHosted(this.provider, apiKey ?? "");
        this.connection = "hosted";
      } catch (error) {
        // Never forward the transport's raw message: it may carry
        // credential material (seq 462 no-leak pin), so it must never
        // reach the UI. A bad key still fails here, visibly, at connect
        // via GET /auth/key — the generic line tells the user to check
        // the key, without echoing what the backend said.
        this.models = [];
        this.connection = "idle";
        this.error = "Could not connect. Check the provider API key, API access, and connection.";
      }
      this.selectedModel = null;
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
      this.onChange();
      return;
    }
    this.connection = "local";
    this.version = verification.version;
    this.models = verification.models;
    const remembered = this.readPersistedModel();
    this.selectedModel = remembered !== null && verification.models.includes(remembered) ? remembered : null;
    this.onChange();
  }

  selectModel(name: string | null): void {
    if (this.pending || (name !== null && !this.models.includes(name))) return;
    this.selectedModel = name;
    if (this.provider === "ollama-local") this.persistModel(name);
    else if (this.connection === "hosted") {
      void this.transport.setHostedModel(name).catch(() => undefined);
    }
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
        ? `Connect and allow sending to ${AI_CHAT_PROVIDERS[this.provider].destination} first.`
        : "Connect to local Ollama and choose a model first.";
      this.onChange();
      return;
    }
    const history: ChatMessage[] = this.messages
      .filter((message) => message.content.length > 0)
      .map(({ role, content }) => ({ role, content }));
    const payload = buildChatPayload(model, history, text, this.attachment?.text ?? null, this.provider);
    this.attachment = null;
    const seq = ++this.requestSeq;
    const key = this.projectKey;
    this.activeRequest = seq;
    this.pending = true;
    this.error = null;
    const userMessage = this.nextMessage("user");
    userMessage.content = text;
    const assistantMessage = { ...this.nextMessage("assistant"), model };
    this.messages = [...this.messages, userMessage, assistantMessage];
    this.onChange();
    let handle: ChatHandle;
    try {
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
          onDone: () => {
            if (!this.isCurrent(seq, key)) return;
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
      );
    } catch {
      // The transport failed before the stream started: drop the empty
      // assistant turn so the conversation keeps only what was sent.
      if (this.isCurrent(seq, key)) {
        this.messages = this.messages.slice(0, -1);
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

  /** Stop the reply in flight. The partial reply stays, marked stopped. */
  stop(): void {
    if (!this.pending) return;
    if (!this.activeHandle) {
      this.stopRequested = true;
      return;
    }
    this.activeHandle.stop();
  }

  /** Clear the conversation. The attachment goes with it — an included
   *  snapshot is part of the conversation it was sent in. */
  clear(): void {
    this.discardConversation();
    this.onChange();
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

  private finishRequest(seq: number, error: string | null): void {
    if (seq !== this.activeRequest) return;
    this.activeRequest = 0;
    this.pending = false;
    this.activeHandle = null;
    if (error !== null) {
      // A failed reply leaves no empty assistant turn behind.
      const last = this.messages[this.messages.length - 1];
      if (last?.role === "assistant" && last.content === "") {
        this.messages = this.messages.slice(0, -1);
      }
      this.error = error;
    }
    this.onChange();
  }
}
