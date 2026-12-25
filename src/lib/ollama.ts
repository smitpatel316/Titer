// Local-only Ollama policy (Plane seq 462): everything the read-only AI
// Chat panel decides before a chat payload may leave the app. Pure — no
// Tauri imports, so tests/checks.ts exercises it with a mock transport.
//
// The native adapter (src-tauri/src/ai.rs) owns the actual HTTP:
// fixed to http://127.0.0.1:11434, redirects and HTTP proxies disabled.
// This module owns the policy: which daemon versions are supported,
// which models are local and chat-capable, and the exact payload shape.
//
// The gate is fail-closed at every step: an unreachable daemon, an
// unparseable or too-old version, a missing or false cloud status, and
// any unverifiable model all block Send. There is deliberately no
// consent-checkbox fallback — the brief forbids it.

import type { AiChatEffort, AiProviderId, HostedAiProviderId } from "./ai-providers";
import type { AiChatThread } from "./ai-chat-threads";

/** Earliest Ollama release verified to expose `GET /api/status` with the
 *  `cloud.disabled` field: 0.35.1, measured against a real server (Oct
 *  2026). The endpoint is undocumented in Ollama's API docs, so the pin
 *  is the measured version, not a documented one. Latest release at the
 *  time of writing: 0.40.18 (Nov 2026). */
export const OLLAMA_MIN_VERSION = "0.35.1";

/** Where the chosen model is remembered: local UI preference only, never
 *  in a project file. */
export const AI_CHAT_MODEL_PREF_KEY = "titer.ai-chat.model";

/** Where effort choices are remembered: a JSON map of
 *  `"<provider>::<model>"` to `"low" | "medium" | "high"`, local UI
 *  preference only, never in a project file. One entry per (provider,
 *  model) — switching models restores each model's own level. */
export const AI_CHAT_EFFORT_PREF_KEY = "titer.ai-chat.effort";

export interface OllamaStatus {
  version: string;
  cloudDisabled: boolean;
  cloudSource: string;
}

export type ChatRole = "user" | "assistant" | "system";
export interface ChatMessage {
  role: ChatRole;
  content: string;
}

/** Why local verification failed — the only failure strings the panel
 *  ever shows or logs. Never a message body. */
export type VerifyFailure = "unavailable" | "unsupported-version" | "cloud-enabled";

/** A tool call the model made during a reply: one activity row in the
 *  assistant message. `resultSummary` is the one-line outcome; `detail`
 *  is the raw result, live-only — it renders behind the row's expand
 *  control and is stripped before the thread is persisted, so the
 *  stored transcript never carries it. */
export interface AiChatToolCall {
  id: string;
  name: string;
  summary: string;
  status: "running" | "awaiting-confirmation" | "done" | "error";
  resultSummary?: string;
  /** Raw result text for the expanded row. Absent on restored
   *  threads (never persisted); the row then expands to
   *  `resultSummary`. */
  detail?: string;
  /** Epoch ms by which a gated call must be answered or it is not
   *  run (seq 691). Set while "awaiting-confirmation", cleared when
   *  the call resolves; the confirm row counts it down. */
  confirmDeadlineAt?: number;
}

/** The tool events a chat turn emits, alongside text chunks. */
export interface AiChatToolCallEvent {
  id: string;
  name: string;
  summary: string;
}

export interface AiChatToolResultEvent {
  id: string;
  ok: boolean;
  summary: string;
  /** Raw result text for the expanded row (seq 763). Optional/null so
   *  older transports and duplicate-call events still type-check. */
  detail?: string | null;
}

export interface AiChatToolConfirmEvent {
  id: string;
  name: string;
  summary: string;
  args: string;
  /** Seconds to answer before the call is not run (backend-enforced,
   *  seq 691). Optional so older transports/mocks still type-check;
   *  the session falls back to the backend's 60 s. */
  timeout_secs?: number;
}

export type OllamaVerification =
  | { ok: true; version: string; models: string[]; toolsModels: string[] }
  | { ok: false; reason: VerifyFailure };

/** A streaming chat, cancellable via Stop. `confirmTool` answers a
 *  gated tool call the backend is waiting on. */
export interface ChatHandle {
  requestId: string;
  stop(): void;
  confirmTool(toolCallId: string, approved: boolean): void;
}

export interface ChatEvents {
  onChunk(text: string): void;
  onDone(): void;
  onError(message: string): void;
  onCancelled(): void;
  onToolCall(event: AiChatToolCallEvent): void;
  onToolResult(event: AiChatToolResultEvent): void;
  onToolConfirm(event: AiChatToolConfirmEvent): void;
}

export interface HostedConnect {
  models: string[];
  endpoint: string | null;
  model: string | null;
  /** The models the provider reports as tool-capable, or null when
   *  unknown (only OpenRouter gets the live check). */
  toolsModels: string[] | null;
  /** Sweep 173 D2: whether the connection was actually saved to
   *  auth.json. Absent on mocks/older transports (reads as saved);
   *  false must surface a warning — the connect form promises the
   *  key is saved so the connection restores on reopen. */
  persisted?: boolean;
}

/** Sweep 173 D3: legacy keychain import outcome. `reason` is a
 *  machine-readable code the session turns into plain language —
 *  never a silent no-op behind the import button. */
export interface LegacyImportResult {
  imported: boolean;
  reason: string;
}

export interface HostedRestore extends HostedConnect {
  provider: HostedAiProviderId;
  allowHosted: boolean;
}

/** The native adapter implements this interface. Tests can inject a transport. */
export interface AiChatTransport {
  status(provider: "ollama-local"): Promise<OllamaStatus>;
  tags(provider: "ollama-local"): Promise<string[]>;
  show(provider: "ollama-local", model: string): Promise<string[]>;
  /** `endpoint` is the generic provider's base URL only; named
   *  providers always use their baked-in address. */
  connectHosted(provider: HostedAiProviderId, apiKey: string, endpoint?: string, model?: string): Promise<HostedConnect>;
  restoreHosted(): Promise<HostedRestore | null>;
  /** Explicit user-clicked import of a legacy keychain-era key into auth.json. Optional: mocks omit it. */
  importLegacyKeychainKey?(): Promise<LegacyImportResult | boolean>;
  /** Sweep 173 D4: an orphaned legacy keychain key awaits explicit
   *  cleanup (tombstone check only — never prompts). Optional. */
  legacyKeychainCleanupPending?(): Promise<boolean>;
  /** Explicit user-clicked removal of that orphaned key. Optional. */
  deleteLegacyKeychainKey?(): Promise<boolean>;
  /** Sweep 173 D2: resolve false when the change was not persisted
   *  (void on mocks/older transports reads as saved). */
  setHostedConsent(allowed: boolean): Promise<boolean | void>;
  setHostedModel(model: string | null): Promise<boolean | void>;
  disconnectHosted(provider: HostedAiProviderId): Promise<void>;
  /** Message history (history lane): threads persist in the app-data
   *  dir via the backend. `listThreads` returns the threads for one
   *  project + provider, newest first; `saveThread` upserts one thread
   *  (a thread with no messages is never saved); `deleteThread`
   *  removes it. Both report whether the on-disk write landed:
   *  storage is best-effort, so a failed save must not break chat
   *  (the caller keeps the in-memory thread working), but a failed
   *  delete must not drop the thread from the list — it would
   *  resurrect on the next load. A failed list reads as "no history". */
  listThreads(projectKey: string, provider: AiProviderId): Promise<AiChatThread[]>;
  saveThread(thread: AiChatThread): Promise<boolean>;
  deleteThread(id: string): Promise<boolean>;
  chat(
    provider: AiProviderId,
    model: string,
    messages: ChatMessage[],
    events: ChatEvents,
    allowHosted?: boolean,
    endpoint?: string,
    /** Sent only when the model offers an effort level; undefined
     *  otherwise, so a non-reasoning model never sees the parameter. */
    effort?: AiChatEffort,
  ): Promise<ChatHandle>;
}

/** `x.y.z` from the front of a version string (`0.40.14-rc.1` parses as
 *  0.40.14); null when there is no such triple. */
export function parseOllamaVersion(version: string): [number, number, number] | null {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/** Whether the daemon is new enough to expose the cloud status the gate
 *  needs. Unparseable versions fail closed. */
export function isSupportedOllamaVersion(version: string): boolean {
  const parsed = parseOllamaVersion(version);
  if (!parsed) return false;
  const [major, minor, patch] = parsed;
  const [wantMajor, wantMinor, wantPatch] = parseOllamaVersion(OLLAMA_MIN_VERSION)!;
  if (major !== wantMajor) return major > wantMajor;
  if (minor !== wantMinor) return minor > wantMinor;
  return patch >= wantPatch;
}

/** A cloud-backed model: its tag is `cloud`, or ends in `-cloud`
 *  (e.g. `gemma4:cloud`, `deepseek-v4.1-flash:1017-cloud`). Cloud models
 *  are never downloaded — the local server forwards them — so they are
 *  rejected outright, never listed. */
export function isCloudBackedModel(name: string): boolean {
  const tag = name.split(":").pop() ?? "";
  return tag === "cloud" || tag.endsWith("-cloud");
}

/** Chat needs the `completion` capability (`POST /api/show`). Anything
 *  else — embedding-only, vision-only — is not a chat model. */
export function isChatCapable(capabilities: string[]): boolean {
  return capabilities.includes("completion");
}

/** Verify a daemon is local and safe to send to: reachable, new enough
 *  to report its cloud status, cloud features disabled, then the locally
 *  installed, chat-capable models. A model whose capabilities cannot be
 *  read is skipped (unverifiable entries are rejected, not listed).
 *  `toolsModels` names the chat-capable models that also report the
 *  `tools` capability — only those get the MCP tool loop. */
export async function verifyLocalOllama(transport: AiChatTransport): Promise<OllamaVerification> {
  let status: OllamaStatus;
  try {
    status = await transport.status("ollama-local");
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  if (!isSupportedOllamaVersion(status.version)) {
    return { ok: false, reason: "unsupported-version" };
  }
  if (status.cloudDisabled !== true) {
    return { ok: false, reason: "cloud-enabled" };
  }
  let tags: string[];
  try {
    tags = await transport.tags("ollama-local");
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const models: string[] = [];
  const toolsModels: string[] = [];
  for (const name of tags) {
    if (isCloudBackedModel(name)) continue;
    let capabilities: string[];
    try {
      capabilities = await transport.show("ollama-local", name);
    } catch {
      continue;
    }
    if (isChatCapable(capabilities)) {
      models.push(name);
      if (isToolCapable(capabilities)) toolsModels.push(name);
    }
  }
  return { ok: true, version: status.version, models, toolsModels };
}

/** Tool use needs the `tools` capability (`POST /api/show`) on top of
 *  chat. A model without it gets plain text, never a tools array it
 *  cannot use. */
export function isToolCapable(capabilities: string[]): boolean {
  return capabilities.includes("tools");
}

/** Turn payload. Only the current request includes the previewed snapshot.
 *  Hosted adapters receive snapshot data in the user message. Ollama keeps
 *  its existing separate snapshot message. */
export interface ChatPayload {
  model: string;
  stream: true;
  messages: ChatMessage[];
}

export function buildChatPayload(
  model: string,
  history: ChatMessage[],
  text: string,
  attachmentText: string | null,
  provider: AiProviderId = "ollama-local",
): ChatPayload {
  const messages: ChatMessage[] = [...history];
  const snapshot = attachmentText === null ? null : `Result summary (read-only snapshot):\n${attachmentText}`;
  if (snapshot !== null && provider === "ollama-local") {
    messages.push({ role: "system", content: snapshot });
  }
  messages.push({
    role: "user",
    content: snapshot !== null && provider !== "ollama-local" ? `${text}\n\n${snapshot}` : text,
  });
  return { model, stream: true, messages };
}

/** What identifies the project a conversation belongs to: the saved
 *  path, or — for an untitled project — its first root node's id, which
 *  changes when a different project is opened in the window. */
export function projectKeyFor(filePath: string | null, rootOrder: string[]): string {
  return filePath ?? `untitled:${rootOrder[0] ?? "empty"}`;
}

/** Whether Send may fire: a verified local daemon, a model that is
 *  still installed, non-empty text, and no reply in flight. */
export function canSend(
  verification: OllamaVerification,
  selectedModel: string | null,
  text: string,
  pending: boolean,
): boolean {
  return (
    verification.ok &&
    selectedModel !== null &&
    verification.models.includes(selectedModel) &&
    text.trim().length > 0 &&
    !pending
  );
}
