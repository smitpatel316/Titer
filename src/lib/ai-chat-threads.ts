// AI Chat message history (history lane): threads persist in the
// app-data dir as one JSON file next to hosted-connection.json (Rust
// side: src-tauri/src/ai_chat_threads.rs). A thread is scoped to one
// project AND one provider — switching either starts a fresh thread,
// and the old one waits in the list until you switch back (the
// session's standing rule: provider changes never forward old turns).
// The session is the store of record; the file is the durable copy.
//
// The library's ExportedMessageRepository is NOT the serialization
// shape: our messages carry session-only state (tool-call rows with
// confirm state, the stopped flag, the replying model) that the
// library's ThreadMessage tree cannot round-trip, and we use no
// branches. The session serializes its own messages and the panel
// converts on read, exactly like the live thread.
import type { AiChatMessage } from "./ai-chat-session";
import type { AiProviderId } from "./ai-providers";

/** The context cap the backend enforces per request (ai_provider.rs
 *  MAX_CHAT_BYTES): a thread whose payload would exceed this fails to
 *  send with "This conversation is too long. Start a new chat." */
export const MAX_CHAT_CONTEXT_BYTES = 128 * 1024;

/** One persisted conversation. */
export interface AiChatThread {
  id: string;
  title: string;
  projectKey: string;
  provider: AiProviderId;
  model: string | null;
  createdAt: number;
  updatedAt: number;
  messages: AiChatMessage[];
}

/** What the thread list renders — metadata only, never message bodies. */
export interface AiChatThreadMeta {
  id: string;
  title: string;
  updatedAt: number;
}

/** Title from the first user message: first line, single-spaced,
 *  capped at 48 chars with an ellipsis. Deterministic — no model call. */
export function threadTitleFor(text: string): string {
  const first = text.split(/\r?\n/)[0]?.trim().replace(/\s+/g, " ") ?? "";
  if (first.length === 0) return "New chat";
  return first.length > 48 ? `${first.slice(0, 47).trimEnd()}…` : first;
}

/** Bytes the backend counts toward the context cap: the payload's
 *  message content, in UTF-8 bytes (the Rust side sums content.len()).
 *  The attachment counts as the system message it becomes in the
 *  payload. Approximate — the indicator, not the gate. */
export function chatContextBytes(
  messages: readonly { content: string }[],
  attachmentText: string | null = null,
): number {
  const encoder = new TextEncoder();
  let total = 0;
  for (const message of messages) total += encoder.encode(message.content).length;
  if (attachmentText !== null) {
    total += encoder.encode(`Result summary (read-only snapshot):\n${attachmentText}`).length;
  }
  return total;
}
