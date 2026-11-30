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

/** Earliest Ollama release verified to expose `GET /api/status` with the
 *  `cloud.disabled` field: 0.35.1, measured against a real server (Oct
 *  2026). The endpoint is undocumented in Ollama's API docs, so the pin
 *  is the measured version, not a documented one. Latest release at the
 *  time of writing: 0.40.18 (Nov 2026). */
export const OLLAMA_MIN_VERSION = "0.35.1";

/** Where the chosen model is remembered: local UI preference only, never
 *  in a project file. */
export const AI_CHAT_MODEL_PREF_KEY = "titer.ai-chat.model";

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

export type OllamaVerification =
  | { ok: true; version: string; models: string[] }
  | { ok: false; reason: VerifyFailure };

/** A streaming chat, cancellable via Stop. */
export interface ChatHandle {
  requestId: string;
  stop(): void;
}

export interface ChatEvents {
  onChunk(text: string): void;
  onDone(): void;
  onError(message: string): void;
  onCancelled(): void;
}

/** The providers the Rust layer wires. `"ollama-local"` is the only one
 *  in v1 — a user-installed Ollama on this computer. Hosted providers
 *  stay unwired until a separate brief, behind explicit egress consent. */
export type AiProviderId = "ollama-local";

/** The transport the session talks to. The native one lives in
 *  src/native.ts (`TauriAiTransport`); tests use a mock. `chat`
 *  must re-check the cloud gate before starting the stream, so a daemon
 *  reconfigured mid-session cannot slip a payload past the gate. */
export interface AiChatTransport {
  status(provider: AiProviderId): Promise<OllamaStatus>;
  tags(provider: AiProviderId): Promise<string[]>;
  show(provider: AiProviderId, model: string): Promise<string[]>;
  chat(provider: AiProviderId, model: string, messages: ChatMessage[], events: ChatEvents): Promise<ChatHandle>;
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
 *  read is skipped (unverifiable entries are rejected, not listed). */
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
  for (const name of tags) {
    if (isCloudBackedModel(name)) continue;
    let capabilities: string[];
    try {
      capabilities = await transport.show("ollama-local", name);
    } catch {
      continue;
    }
    if (isChatCapable(capabilities)) models.push(name);
  }
  return { ok: true, version: status.version, models };
}

/** The exact chat payload. The conversation history is user/assistant
 *  turns only; an included result snapshot rides as a `system` message
 *  in front of the new user turn, so it is scoped to that turn and never
 *  stored as conversation. */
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
): ChatPayload {
  const messages: ChatMessage[] = [...history];
  if (attachmentText !== null) {
    messages.push({
      role: "system",
      content: `Result summary (read-only snapshot):\n${attachmentText}`,
    });
  }
  messages.push({ role: "user", content: text });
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
