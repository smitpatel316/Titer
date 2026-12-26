// Settings → AI connections (v3 Phase 1): the switch that starts the
// in-process MCP server, the local token, the one Claude Code command, and
// the Activity log. The server is off by default and only ever starts
// from here — an agent cannot change any of this (roadmap §3).
import * as React from "react";
import { CaretRightIcon } from "@phosphor-icons/react";
import { Dialog } from "../ui/dialog";
import { Button, Input, Switch } from "../ui/controls";
import {
  aiChatToolsSetGroups,
  aiChatToolsSettings,
  isNative,
  mcpActivity,
  mcpAllowlist,
  mcpClaudeCodeCommand,
  mcpConnectAntigravity,
  mcpConnectChatGpt,
  mcpErrorLog,
  mcpErrorLogConsent,
  mcpFeedback,
  mcpFeedbackConsent,
  mcpFlushErrorLog,
  mcpOpenAntigravity,
  mcpOpenChatGpt,
  mcpRegenerateToken,
  mcpSendSavedFeedback,
  mcpSetAllowlist,
  mcpSetEnabled,
  mcpSetErrorLogConsent,
  mcpSetFeedbackConsent,
  mcpStatus,
  mcpToken,
  openLink,
  type AiChatToolSettings,
  type ErrorLogEntry,
  type FeedbackEntry,
  type McpAllowlistGroup,
  type McpStatus,
} from "../native";
import { chatGroupDescription, chatGroupsAddingTools } from "../lib/ai-chat-tool-groups";
import { useProjectStore } from "../store/use-project-store";
import { AI_STARTER_PROMPT, buildAntigravityConfig, buildChatGptSetupCard } from "../lib/ai-prompt";

/** One Activity-log line, read for a person: "14:02 titer_read_tables ✓". */
function activityLine(line: string): string {
  try {
    const entry = JSON.parse(line) as { ts?: number; tool?: string; event?: string; ok?: boolean };
    const time = entry.ts ? new Date(entry.ts * 1000).toLocaleTimeString() : "";
    const what = entry.tool ?? entry.event ?? "?";
    const mark = entry.ok === undefined ? "" : entry.ok ? " ✓" : " ✗";
    return `${time} ${what}${mark}`;
  } catch {
    return line.slice(0, 200);
  }
}

/** A labelled block of the dialog, full-width (unlike Field, whose children
 *  sit in a 160 px box for small controls). */
function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <h3 className="text-regular font-semibold">{label}</h3>
      {children}
    </div>
  );
}

function Disclosure({ label, summary, onClose, children }: {
  label: string;
  summary?: string;
  onClose?: () => void;
  children: React.ReactNode;
}) {
  return (
    <details
      className="group/disclosure border-t border-separator"
      onToggle={(event) => {
        if (!event.currentTarget.open) onClose?.();
      }}
    >
      <summary className="flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-md px-1 text-regular focus-visible:ring-2 focus-visible:ring-accent [&::-webkit-details-marker]:hidden">
        <CaretRightIcon aria-hidden="true" className="size-3.5 shrink-0 text-secondary group-open/disclosure:rotate-90" />
        <span className="font-medium">{label}</span>
        {summary && <span className="ml-auto text-right text-small text-secondary">{summary}</span>}
      </summary>
      <div className="flex flex-col gap-3 pb-3 pl-6 pr-1">{children}</div>
    </details>
  );
}

function ToggleRow({ label, description, checked, disabled, onChange }: {
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const descriptionId = React.useId();
  return (
    <div>
      <label className="flex min-h-7 cursor-pointer items-center justify-between gap-3 text-regular">
        <span>{label}</span>
        <Switch
          checked={checked}
          disabled={disabled}
          onChange={onChange}
          aria-describedby={description ? descriptionId : undefined}
        />
      </label>
      {description && (
        <p id={descriptionId} className="text-small text-secondary">
          {description}
        </p>
      )}
    </div>
  );
}

/** The context lines of a feedback entry, as plain text (kind first). */
function feedbackIssueBody(entry: FeedbackEntry): string {
  const meta = [
    `Kind: ${entry.kind}`,
    entry.context.app_version
      ? `App: Titer ${entry.context.app_version} on ${entry.context.os ?? "unknown OS"}`
      : null,
    entry.context.project_file ? `Project file: ${entry.context.project_file}` : null,
    entry.context.failed_tool ? `Failed tool/step: ${entry.context.failed_tool}` : null,
    entry.context.recent_activity?.length
      ? `Recent activity: ${entry.context.recent_activity
          .map((a) => `${a.tool}${a.ok === undefined ? "" : a.ok ? " ✓" : " ✗"}`)
          .join(", ")}`
      : null,
  ].filter((l): l is string => l !== null);
  return [...meta, "", "Details:", entry.details].join("\n");
}

/** The whole entry as plain text, for Copy. */
function feedbackText(entry: FeedbackEntry): string {
  return `[${entry.kind}] ${entry.summary}\n${new Date(entry.ts * 1000).toLocaleString()}\n\n${feedbackIssueBody(entry)}`;
}

export function errorReportSendStatus(result: Awaited<ReturnType<typeof mcpFlushErrorLog>>): string {
  const { sharing, sent, failed } = result;
  if (sharing === "disabled") return "Turn on error report sharing to send these reports.";
  const messages: string[] = [];
  if (sent > 0) messages.push(`Sent ${sent} report${sent === 1 ? "" : "s"}.`);
  if (failed > 0) messages.push(`${failed} couldn’t be sent. Try again.`);
  return messages.join(" ") || "No new reports to send.";
}

export function AiConnectionsDialog() {
  const { selector, closeSelector } = useProjectStore();
  const open = selector?.kind === "ai-connections";
  const [status, setStatus] = React.useState<McpStatus | null>(null);
  const [visibleToken, setVisibleToken] = React.useState<string | null>(null);
  const [activity, setActivity] = React.useState<string[]>([]);
  const [feedback, setFeedback] = React.useState<FeedbackEntry[]>([]);
  const [feedbackSharing, setFeedbackSharing] = React.useState<boolean | null>();
  const [errorLog, setErrorLog] = React.useState<ErrorLogEntry[]>([]);
  const [errorLogSharing, setErrorLogSharing] = React.useState<boolean | null>();
  const [allowlist, setAllowlist] = React.useState<McpAllowlistGroup[] | null>(null);
  const [chatTools, setChatTools] = React.useState<AiChatToolSettings | null>(null);
  const [copiedFeedback, setCopiedFeedback] = React.useState<string | null>(null);
  const [sentFeedback, setSentFeedback] = React.useState<string[]>([]);
  const [flushMessage, setFlushMessage] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [copied, setCopied] = React.useState<"token" | "endpoint" | "command" | "antigravity" | "chatgpt" | "prompt" | null>(null);
  const [confirmRegen, setConfirmRegen] = React.useState(false);
  const [antigravityConsent, setAntigravityConsent] = React.useState(false);
  const [antigravityMessage, setAntigravityMessage] = React.useState("");
  const [chatgptConsent, setChatgptConsent] = React.useState(false);
  const [chatgptMessage, setChatgptMessage] = React.useState("");

  const openRef = React.useRef(false);
  const copyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const regenTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackCopyTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearCopyTimers = React.useCallback(() => {
    if (regenTimerRef.current !== null) {
      clearTimeout(regenTimerRef.current);
      regenTimerRef.current = null;
    }
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (feedbackCopyTimerRef.current !== null) {
      clearTimeout(feedbackCopyTimerRef.current);
      feedbackCopyTimerRef.current = null;
    }
  }, []);

  const refresh = React.useCallback(async () => {
    if (!isNative) return;
    // Sweep 176 C19: each section settles independently — one failing
    // call must not leave every other section stale or its toggles
    // disabled. Failures are named together in the error line.
    const failures: string[] = [];
    const settle = async <T,>(label: string, load: () => Promise<T>, apply: (v: T) => void) => {
      try {
        const value = await load();
        if (openRef.current) apply(value);
      } catch (err) {
        failures.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      }
    };
    await settle("status", mcpStatus, setStatus);
    await Promise.all([
      settle("permissions", mcpAllowlist, setAllowlist),
      settle("chat tools", aiChatToolsSettings, setChatTools),
      settle("activity", () => mcpActivity(10), setActivity),
      settle("feedback", mcpFeedback, setFeedback),
      settle("feedback sharing", mcpFeedbackConsent, setFeedbackSharing),
      settle("error log", mcpErrorLog, setErrorLog),
      settle("error-log sharing", mcpErrorLogConsent, setErrorLogSharing),
    ]);
    if (!openRef.current) return;
    setError(failures.length ? `Some sections couldn't refresh — ${failures.join("; ")}` : "");
  }, []);

  React.useEffect(() => {
    openRef.current = open;
    if (!open) {
      clearCopyTimers();
      return;
    }
    setVisibleToken(null);
    setConfirmRegen(false);
    setSentFeedback([]);
    setCopied(null);
    setCopiedFeedback(null);
    setFlushMessage("");
    setFeedbackSharing(undefined);
    setErrorLogSharing(undefined);
    setAntigravityConsent(false);
    setAntigravityMessage("");
    setChatgptConsent(false);
    setChatgptMessage("");
    void refresh();
    return () => {
      openRef.current = false;
      clearCopyTimers();
    };
  }, [open, refresh, clearCopyTimers]);

  const copy = async (what: NonNullable<typeof copied>, getText: () => string | Promise<string>) => {
    try {
      // Start the clipboard write inside the click gesture. WebKit can
      // reject a write started after the async native credential lookup.
      const content = Promise.resolve().then(getText);
      if (typeof ClipboardItem !== "undefined") {
        await navigator.clipboard.write([
          new ClipboardItem({ "text/plain": content.then((text) => new Blob([text], { type: "text/plain" })) }),
        ]);
      } else {
        await navigator.clipboard.writeText(await content);
      }
      if (!openRef.current) return;
      setError("");
      setCopied(what);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null;
        if (openRef.current) setCopied((c) => (c === what ? null : c));
      }, 2000);
    } catch (err) {
      if (openRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleToken = async () => {
    try {
      const next = visibleToken === null ? await mcpToken() : null;
      if (openRef.current) setVisibleToken(next);
    } catch (err) {
      if (openRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  };

  const copyFeedback = async (entry: FeedbackEntry) => {
    try {
      await navigator.clipboard.writeText(feedbackText(entry));
      if (!openRef.current) return;
      setCopiedFeedback(entry.feedback_id);
      if (feedbackCopyTimerRef.current !== null) clearTimeout(feedbackCopyTimerRef.current);
      feedbackCopyTimerRef.current = setTimeout(() => {
        feedbackCopyTimerRef.current = null;
        if (openRef.current) setCopiedFeedback((c) => (c === entry.feedback_id ? null : c));
      }, 2000);
    } catch (err) {
      if (openRef.current) setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Sends one saved report straight to the team (seq 453): the direct
   *  send that replaces the old pre-filled GitHub issue — Issues are off
   *  on the repo. The server copy is consent-gated, like every other
   *  send; when sharing is off the report stays on this Mac and the
   *  button says so. When sharing is ON and the send fails, the
   *  delivery error is what the user sees — not the sharing-off copy. */
  const sendSavedFeedback = async (entry: FeedbackEntry) => {
    try {
      const out = await mcpSendSavedFeedback(entry.feedback_id);
      if (out.sent)
        setSentFeedback((sent) =>
          sent.includes(entry.feedback_id) ? sent : [...sent, entry.feedback_id],
        );
      else setError(out.error ?? out.note ?? "Sharing is off, so the report stays on this computer.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** Sends the unsent error reports (seq 453's crash path, and the
   *  fallback the crash dialog points at): with error sharing on, the
   *  backlog goes through the flush; with it off, nothing is sent and
   *  the message says to turn sharing on first. */
  const sendUnsentErrorReports = async () => {
    setBusy(true);
    setFlushMessage("");
    setError("");
    try {
      setFlushMessage(errorReportSendStatus(await mcpFlushErrorLog()));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (enabled: boolean) => {
    setBusy(true);
    try {
      await mcpSetEnabled(enabled);
      setVisibleToken(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** The feedback-sharing choice (first-run prompt, or this toggle): what
   *  `titer_send_feedback` does with a report once it is saved locally. */
  const toggleSharing = async (sharing: boolean) => {
    setBusy(true);
    try {
      setFeedbackSharing(await mcpSetFeedbackConsent(sharing));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** The error-report-sharing choice (first-run prompt, or this toggle):
   *  what happens to a captured error once it is saved to the local log.
   *  Separate from feedback sharing — turning one on never turns on the
   *  other. */
  const toggleErrorLogSharing = async (sharing: boolean) => {
    setBusy(true);
    try {
      setErrorLogSharing(await mcpSetErrorLogConsent(sharing));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Save the permission groups and notify connected clients. */
  const toggleAllowlistGroup = async (id: string, enabled: boolean) => {
    if (!allowlist) return;
    setBusy(true);
    try {
      const groups = enabled
        ? [...new Set([...allowlist.filter((g) => g.enabled).map((g) => g.id), id])]
        : allowlist.filter((g) => g.enabled && g.id !== id).map((g) => g.id);
      setAllowlist(await mcpSetAllowlist(groups));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** Save the in-app chat's tool groups (seq 683): a separate record
   *  from the allowlist above — what the chat may do, not what external
   *  AI apps may do. Takes effect on the next chat turn. */
  const toggleChatToolGroup = async (id: string, enabled: boolean) => {
    if (!chatTools) return;
    setBusy(true);
    try {
      const groups = enabled
        ? [...new Set([...chatTools.groups.filter((g) => g.enabled).map((g) => g.id), id])]
        : chatTools.groups.filter((g) => g.enabled && g.id !== id).map((g) => g.id);
      setChatTools(await aiChatToolsSetGroups(groups));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const regenerate = async () => {
    if (!confirmRegen) {
      setConfirmRegen(true);
      // Stored and cleared on close (sweep 176 C19): an old timer must
      // not clear a fresh confirmation after reopening.
      if (regenTimerRef.current !== null) clearTimeout(regenTimerRef.current);
      regenTimerRef.current = setTimeout(() => {
        regenTimerRef.current = null;
        if (openRef.current) setConfirmRegen(false);
      }, 4000);
      return;
    }
    if (regenTimerRef.current !== null) {
      clearTimeout(regenTimerRef.current);
      regenTimerRef.current = null;
    }
    setConfirmRegen(false);
    setBusy(true);
    try {
      await mcpRegenerateToken();
      setVisibleToken(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  /** One-click Antigravity setup, after the consent panel: turns the server
   *  on (persisted opt-in) and writes the stdio `titer` entry into
   *  Antigravity's config — no token anywhere. */
  const connectAntigravity = async () => {
    setBusy(true);
    try {
      const result = await mcpConnectAntigravity();
      setAntigravityConsent(false);
      setAntigravityMessage(
        result.outcome === "already_connected"
          ? "Already connected — Titer is already in Antigravity's MCP config."
          : "Connected — open Antigravity and click Refresh under Installed MCP Servers.",
      );
      setError("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openAntigravity = async () => {
    try {
      await mcpOpenAntigravity();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  /** One-click ChatGPT setup, after the consent panel: turns the server
   *  on (persisted opt-in) and leaves the paste-ready details + the
   *  Plugins page one tap away. Unlike Antigravity there is no config
   *  file to write and no registration deep link — ChatGPT keeps its MCP
   *  servers server-side — so the user still pastes the details into
   *  Add → Connect to a custom MCP. The copy stays a real tap: starting
   *  it after the native connect would leave the click gesture, and
   *  WebKit can reject a clipboard write started outside one. */
  const connectChatGpt = async () => {
    setBusy(true);
    try {
      const result = await mcpConnectChatGpt();
      setChatgptConsent(false);
      setChatgptMessage(
        result.outcome === "already_connected"
          ? "Server already on — copy the server details and paste them into ChatGPT's Add → Connect to a custom MCP form."
          : "Server on — copy the server details and paste them into ChatGPT's Add → Connect to a custom MCP form.",
      );
      setError("");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const openChatGpt = async () => {
    try {
      await mcpOpenChatGpt();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const endpoint = status?.running ? status.endpoint : null;
  const enabledTools = new Set(allowlist?.filter((group) => group.enabled).flatMap((group) => group.tools)).size;
  // Only the chat groups that add a tool beyond the default set get a
  // toggle (seq 683): read-only groups are already always available to
  // the chat, so listing them would offer a toggle that changes nothing.
  const chatGroups = chatTools ? chatGroupsAddingTools(chatTools.groups, chatTools.default_tools) : [];
  const enabledChatGroups = chatGroups.filter((group) => group.enabled).length;

  return (
    <Dialog
      open={open}
      // No dismiss while an IPC is in flight (the Export All contract):
      // Escape must not close over a connect whose outcome line the
      // user then never sees.
      onClose={busy ? undefined : closeSelector}
      dismissLabel="Done"
      title="AI Connections"
      description="Connect AI apps to projects open in Titer through a local server."
    >
      {!isNative ? (
        <p className="text-regular text-secondary">Open the Titer desktop app to use AI connections.</p>
      ) : (
        <>
          <div className="flex max-h-[min(64vh,34rem)] flex-col gap-4 overflow-y-auto px-0.5">
            <div className="rounded-lg bg-control px-3 py-2">
              <ToggleRow
                label="Allow AI apps to connect"
                checked={status?.enabled ?? false}
                disabled={busy || status === null}
                onChange={(enabled) => void toggle(enabled)}
              />
              <p role="status" className="text-small text-secondary">
                {status === null ? "Checking server…"
                  : status.running ? "Server running on this device"
                  : status.enabled ? "Server enabled but unavailable"
                  : "Server off"}
              </p>
            </div>

            <Section label="Connect an app">
              <div className="flex min-h-9 items-center justify-between gap-3">
                <div>
                  <p className="text-regular">Antigravity</p>
                </div>
                <Button
                  variant="accent"
                  className="shrink-0"
                  aria-label="Connect to Antigravity"
                  disabled={busy || antigravityConsent}
                  onClick={() => {
                    setAntigravityMessage("");
                    setAntigravityConsent(true);
                  }}
                >
                  Connect
                </Button>
              </div>
              {antigravityConsent && (
                <div className="flex flex-col gap-2 rounded-md bg-control p-3">
                  <p className="text-small text-secondary">
                    Titer will add a connector to Antigravity’s global MCP settings
                    and turn on the local server if needed.
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button disabled={busy} onClick={() => setAntigravityConsent(false)}>Cancel</Button>
                    <Button variant="accent" disabled={busy} onClick={() => void connectAntigravity()}>
                      Connect
                    </Button>
                  </div>
                </div>
              )}
              {antigravityMessage && (
                <div className="flex items-center gap-2">
                  <p role="status" className="text-small text-secondary">{antigravityMessage}</p>
                  <Button className="shrink-0" onClick={() => void openAntigravity()}>Open Antigravity</Button>
                </div>
              )}
              <div className="flex min-h-9 items-center justify-between gap-3 border-t border-separator pt-2">
                <div>
                  <p className="text-regular">Claude Code</p>
                  <p className="text-small text-secondary">
                    {endpoint ? "Run the connection command in Terminal." : "Start the server to get a connection command."}
                  </p>
                </div>
                <Button
                  className="shrink-0"
                  disabled={busy || !endpoint}
                  onClick={() => void copy("command", mcpClaudeCodeCommand)}
                >
                  {copied === "command" ? "Copied" : "Copy command"}
                </Button>
              </div>
              <div className="flex min-h-9 items-center justify-between gap-3 border-t border-separator pt-2">
                <div>
                  <p className="text-regular">ChatGPT</p>
                  <p className="text-small text-secondary">Needs a Secure MCP Tunnel or public endpoint to reach ChatGPT's cloud.</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <Button onClick={() => openLink("chatgpt-mcp-guide")}>
                    Setup guide
                  </Button>
                  <Button
                    variant="accent"
                    aria-label="Connect to ChatGPT"
                    disabled={busy || chatgptConsent}
                    onClick={() => {
                      setChatgptMessage("");
                      setChatgptConsent(true);
                    }}
                  >
                    Connect
                  </Button>
                </div>
              </div>
              {chatgptConsent && (
                <div className="flex flex-col gap-2 rounded-md bg-control p-3">
                  <p className="text-small text-secondary">
                    Titer will turn on the local server if needed. Then copy the server details
                    and paste them into ChatGPT’s Add → Connect to a custom MCP form. ChatGPT
                    can’t reach this Mac’s local address directly, so replace the 127.0.0.1
                    address in the copied details with your server’s public address first —
                    for a private server, use OpenAI’s Secure MCP Tunnel (see Setup guide).
                  </p>
                  <div className="flex justify-end gap-2">
                    <Button disabled={busy} onClick={() => setChatgptConsent(false)}>Cancel</Button>
                    <Button variant="accent" disabled={busy} onClick={() => void connectChatGpt()}>
                      Connect
                    </Button>
                  </div>
                </div>
              )}
              {chatgptMessage && (
                <div className="flex flex-wrap items-center gap-2">
                  <p role="status" className="text-small text-secondary">{chatgptMessage}</p>
                  <Button
                    className="shrink-0"
                    disabled={busy || !endpoint}
                    onClick={() => {
                      if (!endpoint) return;
                      void copy("chatgpt", async () => buildChatGptSetupCard(endpoint, await mcpToken()));
                    }}
                  >
                    {copied === "chatgpt" ? "Copied" : "Copy server details"}
                  </Button>
                  <Button className="shrink-0" onClick={() => void openChatGpt()}>Open ChatGPT</Button>
                </div>
              )}
            </Section>

            <div>
              <Disclosure label="Permissions" summary={allowlist ? `${enabledTools} tools enabled` : undefined}>
                <p className="text-small text-secondary">
                  Most groups are on by default (96 tools). Destructive, export, cloud, project, feedback and
                  flow stay off until you enable them. There are 42 read-only and 99 that can change data or
                  run actions.
                </p>
                {allowlist === null ? (
                  <p className="text-small text-secondary">Loading permissions…</p>
                ) : (
                  <div className="flex flex-col gap-1 divide-y divide-separator">
                    {allowlist.map((group) => (
                      <div key={group.id} className="py-1">
                        <ToggleRow
                          label={group.label}
                          description={group.description}
                          checked={group.enabled}
                          disabled={busy}
                          onChange={(enabled) => void toggleAllowlistGroup(group.id, enabled)}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </Disclosure>

              <Disclosure
                label="In-app chat tools"
                summary={chatTools ? `${enabledChatGroups} of ${chatGroups.length} groups on` : undefined}
              >
                {chatTools === null ? (
                  <p className="text-small text-secondary">Loading chat tools…</p>
                ) : (
                  <>
                    <p className="text-small text-secondary">
                      The chat can always read data and run analyses ({chatTools.default_tools.length} tools).
                      These groups let it also change things. Every change still asks you first — turning a
                      group on never lets the chat act on its own.
                    </p>
                    <p className="text-small text-secondary">
                      Groups that only read data are not listed — the chat can already use those tools.
                    </p>
                    <div className="flex flex-col gap-1 divide-y divide-separator">
                      {chatGroups.map((group) => (
                        <div key={group.id} className="py-1">
                          <ToggleRow
                            label={group.label}
                            description={chatGroupDescription(group)}
                            checked={group.enabled}
                            disabled={busy}
                            onChange={(enabled) => void toggleChatToolGroup(group.id, enabled)}
                          />
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </Disclosure>

              <Disclosure label="Manual setup" onClose={() => setVisibleToken(null)}>
                <p className="text-small text-secondary">
                  HTTP clients use the loopback address (127.0.0.1) and local token. Claude Desktop uses the bundled stdio bridge.
                </p>
                {endpoint && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="break-all text-small">{endpoint}</code>
                    <Button onClick={() => void copy("endpoint", () => endpoint)}>
                      {copied === "endpoint" ? "Copied" : "Copy address"}
                    </Button>
                  </div>
                )}
                {status?.has_token && (
                  <Section label="Local token">
                    {visibleToken !== null && (
                      <Input aria-label="Local token" readOnly value={visibleToken} className="font-mono" />
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => void toggleToken()}>
                        {visibleToken === null ? "Show token" : "Hide token"}
                      </Button>
                      <Button onClick={() => void copy("token", mcpToken)}>
                        {copied === "token" ? "Copied" : "Copy token"}
                      </Button>
                      <Button disabled={busy || status.running} onClick={() => void regenerate()}>
                        {confirmRegen ? "Confirm regeneration" : "Regenerate token"}
                      </Button>
                    </div>
                    <p className="text-small text-secondary">
                      Keep the token private. Stop the server before rotating it. Clients must reconnect with the new token.
                    </p>
                  </Section>
                )}
                {endpoint && status?.has_token && (
                  <Section label="Antigravity configuration">
                    <p className="text-small text-secondary">
                      Use the global MCP settings file. The configuration contains your local token.
                    </p>
                    <Button
                      className="self-start"
                      onClick={() => void copy("antigravity", async () => buildAntigravityConfig(endpoint, await mcpToken()))}
                    >
                      {copied === "antigravity" ? "Copied" : "Copy configuration"}
                    </Button>
                  </Section>
                )}
                <Button className="self-start" onClick={() => void copy("prompt", () => AI_STARTER_PROMPT)}>
                  {copied === "prompt" ? "Copied" : "Copy starter prompt"}
                </Button>
              </Disclosure>

              <Disclosure label="Activity and reports">
                <Section label="Recent agent activity">
                  {activity.length === 0 ? (
                    <p className="text-small text-secondary">No agent activity yet.</p>
                  ) : (
                    <ul className="space-y-1 break-words font-mono text-small">
                      {activity.map((line, i) => <li key={i}>{activityLine(line)}</li>)}
                    </ul>
                  )}
                </Section>

                <Section label="Feedback from your AI">
                  <ToggleRow
                    label="Share feedback with the Titer team"
                    description={feedbackSharing === undefined
                      ? "Loading sharing preference…"
                      : "Share report text and diagnostic context with the Titer team."}
                    checked={feedbackSharing ?? false}
                    disabled={busy || feedbackSharing === undefined}
                    onChange={(sharing) => void toggleSharing(sharing)}
                  />
                  {feedback.length === 0 ? (
                    <p className="text-small text-secondary">No feedback yet.</p>
                  ) : (
                    <ul className="flex flex-col gap-3">
                      {feedbackSharing !== undefined && !feedbackSharing && (
                        <li className="text-small text-secondary">
                          To send a saved report, turn sharing on above, then use its Send button.
                        </li>
                      )}
                      {feedback.map((entry) => (
                        <li key={entry.feedback_id} className="flex flex-col gap-1 break-words">
                          <p className="text-regular">
                            [{entry.kind}] {entry.summary} — {new Date(entry.ts * 1000).toLocaleString()}
                          </p>
                          <p className="text-small text-secondary">{entry.details}</p>
                          <div className="flex flex-wrap gap-2">
                            <Button onClick={() => void copyFeedback(entry)}>
                              {copiedFeedback === entry.feedback_id ? "Copied" : "Copy report"}
                            </Button>
                            <Button
                              disabled={feedbackSharing === undefined || sentFeedback.includes(entry.feedback_id)}
                              onClick={() => void sendSavedFeedback(entry)}
                            >
                              {sentFeedback.includes(entry.feedback_id) ? "Sent" : "Send to the Titer team"}
                            </Button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </Section>

                <Section label="Anonymous error reports">
                  <ToggleRow
                    label="Share error reports with the Titer team"
                    description={errorLogSharing === undefined
                      ? "Loading sharing preference…"
                      : "Share the error type, scrubbed message and stack, app version and operating system, and what was open."}
                    checked={errorLogSharing ?? false}
                    disabled={busy || errorLogSharing === undefined}
                    onChange={(sharing) => void toggleErrorLogSharing(sharing)}
                  />
                  {errorLog.length === 0 ? (
                    <p className="text-small text-secondary">No errors logged yet.</p>
                  ) : (
                    <ul className="space-y-1 break-words font-mono text-small">
                      {errorLog.slice(0, 5).map((entry) => (
                        <li key={entry.error_id}>
                          {new Date(entry.ts * 1000).toLocaleString()} [{entry.kind}] {entry.error_type}:{" "}
                          {entry.message}{entry.sent ? " — sent" : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  {errorLog.some((e) => !e.sent) && (
                    <Button className="self-start" disabled={busy || errorLogSharing === undefined} onClick={() => void sendUnsentErrorReports()}>
                      Send unsent reports
                    </Button>
                  )}
                  {flushMessage && <p role="status" className="text-small text-secondary">{flushMessage}</p>}
                </Section>
              </Disclosure>
            </div>
          </div>
          {error && <p role="alert" className="break-words text-regular text-support-red">{error}</p>}
        </>
      )}
    </Dialog>
  );
}
