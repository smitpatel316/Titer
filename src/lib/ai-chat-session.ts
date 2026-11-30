// The AI Chat session (Plane seq 462): the framework-free state
// machine behind the panel. One in-memory conversation per project
// window; Clear, project change, and app exit discard it. Nothing here
// touches the project store, the file, telemetry, or logs — the only
// thing persisted is the chosen model name, through the callbacks the
// React provider wires to localStorage.
//
// The session enforces the brief's guards:
// - no traffic before the user connects (the transport is only called
//   from `connect`, and `chat` only from `send` after verification);
// - Send is blocked unless the daemon verified local with cloud features
//   disabled and the selected model is still installed;
// - every streamed chunk is checked against the request and project it
//   was sent for, so a stale response can never land in another
//   conversation or cross a project switch;
// - errors are generic enum strings only — message contents never enter
//   an error path.

import {
  buildChatPayload,
  canSend,
  verifyLocalOllama,
  type AiChatTransport,
  type AiProviderId,
  type ChatHandle,
  type ChatMessage,
  type OllamaVerification,
  type VerifyFailure,
} from "./ollama";

export type AiChatConnection = "idle" | "checking" | "local" | VerifyFailure;

export interface AiChatMessage {
  /** Stable id, so the assistant-ui runtime tracks a message across
   *  streaming chunks instead of seeing a new message each render. */
  id: string;
  role: "user" | "assistant";
  content: string;
  /** The reply was cut short by Stop. */
  stopped?: boolean;
}

export interface AiChatAttachment {
  analysisId: string;
  label: string;
  text: string;
}

export interface AiChatSnapshot {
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
  private readonly provider: AiProviderId = "ollama-local";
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
    this.onChange();
  }

  /** Connect to the local daemon: verify it is local, new enough, and
   *  cloud-disabled, then list the chat-capable models. No traffic
   *  happens before this is called. A remembered model is restored only
   *  when it is still installed. */
  async connect(): Promise<void> {
    if (this.connection === "checking") return;
    this.connection = "checking";
    this.error = null;
    this.onChange();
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
    if (name !== null && !this.models.includes(name)) return;
    this.selectedModel = name;
    this.persistModel(name);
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
    if (!verification || !canSend(verification, this.selectedModel, text, this.pending)) {
      this.error =
        this.connection === "idle"
          ? "Connect to local Ollama first."
          : this.selectedModel === null
            ? "Choose a model first."
            : "This message cannot be sent right now.";
      this.onChange();
      return;
    }
    const model = this.selectedModel!;
    const history: ChatMessage[] = this.messages.map((m) => ({ role: m.role, content: m.content }));
    const payload = buildChatPayload(model, history, text, this.attachment ? this.attachment.text : null);
    const seq = ++this.requestSeq;
    const key = this.projectKey;
    this.activeRequest = seq;
    this.pending = true;
    this.error = null;
    const userMessage = this.nextMessage("user");
    userMessage.content = text;
    const assistantMessage = this.nextMessage("assistant");
    this.messages = [...this.messages, userMessage, assistantMessage];
    this.onChange();
    let handle: ChatHandle;
    try {
      handle = await this.transport.chat(this.provider, model, payload.messages, {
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
      });
    } catch {
      // The transport failed before the stream started: drop the empty
      // assistant turn so the conversation keeps only what was sent.
      if (this.isCurrent(seq, key)) {
        this.messages = this.messages.slice(0, -1);
        this.finishRequest(seq, "The local model could not be reached.");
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
    if (this.pending) this.stop();
    this.discardConversation();
    this.onChange();
  }

  private discardConversation(): void {
    // Stop the stream itself, not just its events: without this the
    // model keeps generating a reply nobody will ever see.
    if (this.pending && this.activeHandle) this.activeHandle.stop();
    this.messages = [];
    this.attachment = null;
    this.error = null;
    this.stopRequested = false;
    if (this.pending) {
      this.pending = false;
      this.activeHandle = null;
    }
  }

  private isCurrent(seq: number, key: string): boolean {
    return seq === this.activeRequest && key === this.projectKey;
  }

  private finishRequest(seq: number, error: string | null): void {
    if (seq !== this.activeRequest) return;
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
