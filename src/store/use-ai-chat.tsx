// The AI Chat session, as React state (Plane seq 462): one
// `AiChatSession` per project window, created on first render, fed by
// the project store's identity so a project change saves the old
// conversation and loads the new project's threads. The chosen Ollama
// model persists in localStorage; a hosted connection persists in the
// application-data directory via the backend (2.0.18) and restores on
// mount; conversations persist per project + provider as threads in
// `ai-chat-threads.json` next to it.

import React from "react";
import {
  type AiChatEffort,
  type AiProviderId,
} from "../lib/ai-providers";
import { AiChatSession, type AiChatAttachment, type AiChatSnapshot } from "../lib/ai-chat-session";
import {
  AI_CHAT_EFFORT_PREF_KEY,
  AI_CHAT_MODEL_PREF_KEY,
  projectKeyFor,
  type AiChatTransport,
} from "../lib/ollama";
import { TauriAiTransport } from "../native";
import { useProjectStore } from "./use-project-store";

export interface AiChatContextValue extends AiChatSnapshot {
  connect: (apiKey?: string, endpoint?: string, model?: string) => Promise<void>;
  disconnect: () => void;
  importLegacyKeychainKey: () => Promise<void>;
  deleteLegacyKeychainKey: () => Promise<void>;
  selectProvider: (provider: AiProviderId) => void;
  setAllowHosted: (allowed: boolean) => void;
  selectModel: (name: string | null) => void;
  selectEffort: (effort: AiChatEffort) => void;
  send: (text: string) => Promise<void>;
  stop: () => void;
  clear: () => void;
  /** Start a fresh thread; the old one stays in the list. */
  newThread: () => void;
  /** Switch to a stored thread by id. */
  switchThread: (id: string) => void;
  /** Rename a stored thread. */
  renameThread: (id: string, title: string) => void;
  /** Delete a stored thread. */
  deleteThread: (id: string) => void;
  /** Re-run the last user turn (drops the trailing assistant reply). */
  reload: () => Promise<void>;
  includeAttachment: (attachment: AiChatAttachment) => void;
  removeAttachment: () => void;
  /** Answer a gated tool call in the reply in flight. */
  confirmTool: (toolCallId: string, approved: boolean) => void;
}

const AiChatContext = React.createContext<AiChatContextValue | null>(null);

/** The effort remembered for one (provider, model): a JSON map of
 *  `"<provider>::<model>"` to the level, in localStorage. Best-effort
 *  like the model preference — a blocked store must not break chat. */
function readPersistedEffort(provider: AiProviderId, model: string): AiChatEffort | null {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(AI_CHAT_EFFORT_PREF_KEY) ?? "null");
    if (typeof parsed !== "object" || parsed === null) return null;
    const value = (parsed as Record<string, unknown>)[`${provider}::${model}`];
    return value === "low" || value === "medium" || value === "high" ? value : null;
  } catch {
    return null;
  }
}

function persistEffort(provider: AiProviderId, model: string, effort: AiChatEffort): void {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(AI_CHAT_EFFORT_PREF_KEY) ?? "null");
    const map: Record<string, string> =
      typeof parsed === "object" && parsed !== null ? (parsed as Record<string, string>) : {};
    map[`${provider}::${model}`] = effort;
    window.localStorage.setItem(AI_CHAT_EFFORT_PREF_KEY, JSON.stringify(map));
  } catch {
    // Preferences are best-effort; a blocked store must not break chat.
  }
}

/** Wraps a project window's content. `transport` is injectable for the
 *  browser UI smoke, which runs against a mock Ollama. */
export function AiChatProvider({ children, transport }: { children: React.ReactNode; transport?: AiChatTransport }) {
  const { filePath, rootOrder } = useProjectStore();
  const [, bump] = React.useReducer((count: number) => count + 1, 0);
  const sessionRef = React.useRef<AiChatSession | null>(null);
  if (sessionRef.current === null) {
    sessionRef.current = new AiChatSession(transport ?? new TauriAiTransport(), {
      projectKey: projectKeyFor(filePath, rootOrder),
      readPersistedModel: () => {
        try {
          return window.localStorage.getItem(AI_CHAT_MODEL_PREF_KEY);
        } catch {
          return null;
        }
      },
      persistModel: (model) => {
        try {
          if (model === null) window.localStorage.removeItem(AI_CHAT_MODEL_PREF_KEY);
          else window.localStorage.setItem(AI_CHAT_MODEL_PREF_KEY, model);
        } catch {
          // Preferences are best-effort; a blocked store must not break chat.
        }
      },
      readPersistedEffort,
      persistEffort,
      onChange: () => bump(),
    });
  }
  const session = sessionRef.current;
  React.useEffect(() => {
    session.setProjectKey(projectKeyFor(filePath, rootOrder));
  }, [filePath, rootOrder, session]);
  // Restore a hosted connection stored by an earlier session, so the
  // panel shows Connected without re-pasting the key (2.0.18). Once,
  // on mount — the session itself guards against a second run.
  // Threads load after the restore settles, so a restored hosted
  // session opens on its latest conversation.
  React.useEffect(() => {
    void session.restoreHosted().then(() => session.loadThreads());
  }, [session]);

  const value: AiChatContextValue = {
    ...session.getSnapshot(),
    connect: (apiKey, endpoint, model) => session.connect(apiKey, endpoint, model),
    disconnect: () => session.disconnect(),
    importLegacyKeychainKey: () => session.importLegacyKeychainKey(),
    deleteLegacyKeychainKey: () => session.deleteLegacyKeychainKey(),
    selectProvider: (provider) => session.selectProvider(provider),
    setAllowHosted: (allowed) => session.setAllowHosted(allowed),
    selectModel: (name) => session.selectModel(name),
    selectEffort: (effort) => session.selectEffort(effort),
    send: (text) => session.send(text),
    stop: () => session.stop(),
    clear: () => session.clear(),
    newThread: () => session.newThread(),
    switchThread: (id) => session.switchThread(id),
    renameThread: (id, title) => session.renameThread(id, title),
    deleteThread: (id) => session.deleteThread(id),
    reload: () => session.reload(),
    includeAttachment: (attachment) => session.includeAttachment(attachment),
    removeAttachment: () => session.removeAttachment(),
    confirmTool: (toolCallId, approved) => session.confirmTool(toolCallId, approved),
  };
  return <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>;
}

export function useAiChat(): AiChatContextValue {
  const value = React.useContext(AiChatContext);
  if (!value) throw new Error("useAiChat must be used inside AiChatProvider");
  return value;
}
