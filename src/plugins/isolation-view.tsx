// Isolation webview UI — marketplace M5 (seq 437), R2 rework (seq 475).
//
// The frame that runs plugin JS, and the notice that says what it is.
// The frame is a sandboxed iframe (`sandbox="allow-scripts"`, no
// `allow-same-origin`): its document is the bundled static asset
// `public/plugin-isolation.html` (PLUGIN_WEBVIEW_FRAME_URL), whose
// external script builds the `titer.*` bridge and runs the plugin's
// entry source after the host posts it by `postMessage`
// (`buildPluginWebviewInit`). Every call the bridge posts is routed
// through `interceptPluginCall` — the Tauri Isolation pattern's
// inspection point — before it reaches the host, and the result (or the
// denial) is posted back.
//
// Session ownership (seq 475): the session is EXTERNALLY owned —
// launched by `launchPluginWebview`, torn down by `onPluginDisabled` /
// `onPluginUninstalled` / `teardownPluginWebview`. This component owns
// only the `message` listener while it is mounted: its effect cleanup
// drops the listener and NOTHING else, so React StrictMode's mount →
// cleanup → remount can never tear the session down before the frame
// finishes loading. Unmounting this view removes the iframe (ending
// that frame's execution) but leaves the session alive for its owner
// to tear down; re-mounting the same session re-attaches to it. The
// iframe is keyed on the whole session identity
// (`pluginWebviewFrameKey`: plugin id + launch time + a hash of the
// entry source), so a replaced session remounts the frame instead of
// letting in-flight replies stamp the new id — and a replaced source
// for the same pluginId actually executes, instead of the frame
// keeping the old source (BUG-REPORT #11 remainder). Every reply is
// stamped with the plugin id captured when its call arrived, never
// with whatever session is current when the reply lands. If a source
// change ever arrives without a remount, the frame itself re-executes
// a changed init (public/plugin-isolation.js) and the effect below
// re-posts init when `session.source` changes, so the new source
// still runs in place.
//
// The honest line, in the only place it is written
// (PLUGIN_SAFETY_NOTICE, isolation.ts): a capability boundary, not a
// sandbox. The notice component below renders that shared string, never
// its own copy — the frame itself no longer shows it (the dialog footer
// offers it on demand instead).

import * as React from "react";
import { Button } from "../ui/controls";
import {
  PLUGIN_SAFETY_NOTICE,
  PLUGIN_WEBVIEW_ERROR_TYPE,
  PLUGIN_WEBVIEW_FRAME_URL,
  PLUGIN_WEBVIEW_READY_TIMEOUT_MS,
  PLUGIN_WEBVIEW_READY_TYPE,
  PLUGIN_WEBVIEW_SANDBOX,
  buildPluginWebviewInit,
  interceptPluginCall,
  pluginWebviewFrameKey,
  type PluginHostHandler,
  type PluginWebviewSession,
} from "./isolation";
import { CAPABILITY_DENIED_CODE, isCapabilityDeniedError } from "./capabilities";

/** The safety notice, for any surface that describes plugin safety —
 *  the enable review, settings, a listing. One shared string, so the
 *  honest line can never drift between surfaces. */
export function PluginIsolationNotice({ pluginName }: { pluginName?: string }) {
  return (
    <p className="text-small text-secondary">
      {pluginName ? `Plugin “${pluginName}”: ` : ""}
      {PLUGIN_SAFETY_NOTICE}
    </p>
  );
}

type PluginCallMessage = {
  type: "titer-plugin-call";
  pluginId: string;
  command: string;
  args: unknown;
  id: number;
};

type PluginFrameMessage = {
  type?: string;
  pluginId?: string;
  command?: string;
  args?: unknown;
  id?: number;
  /** Frame-reported entry failure (see PLUGIN_WEBVIEW_ERROR_TYPE). */
  error?: string;
};

/** The Isolation frame for one launched plugin session. `host` is the
 *  app's per-command wiring (see `createPluginHostRouter`); it runs
 *  only inside the guard, for calls the guard allows. The `session`
 *  is owned by whoever launched it — this component never tears it
 *  down (see the header note). */
export function PluginIsolationWebview({ session, host, selection }: { session: PluginWebviewSession; host: PluginHostHandler; selection?: object | null }) {
  const frameRef = React.useRef<HTMLIFrameElement | null>(null);
  const sessionRef = React.useRef(session);
  sessionRef.current = session;
  const hostRef = React.useRef(host);
  hostRef.current = host;
  // Bounded startup (seq 598): the frame used to sit blank forever when
  // its bootstrap never ran (a blocked script emits no ready and no
  // error). While loading, a timer reports the panel as not started;
  // a frame-reported entry failure does the same at once. Both show a
  // visible error + Retry, which remounts the frame. The error text is
  // rendered as text only (React escapes it) and truncated — never
  // HTML, never the entry source.
  const [frameState, setFrameState] = React.useState<"loading" | "ready" | "error">("loading");
  const [frameError, setFrameError] = React.useState<string | null>(null);
  const [retryNonce, setRetryNonce] = React.useState(0);
  const readyRef = React.useRef(false);

  // Context invalidation carries no table identifiers, paths or data. A panel
  // still needs its current read permission to fetch the new selection.
  React.useEffect(() => {
    if (selection === undefined) return;
    const timer = window.setTimeout(() => {
      if (readyRef.current && session.status === "running") {
        frameRef.current?.contentWindow?.postMessage({ type: "titer-selection-changed" }, "*");
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [session, selection]);

  // Deliver the plugin id, entry source, and command catalogue to the
  // frame. The frame ignores an identical duplicate init, so posting on
  // load AND in answer to its ready message is safe — whichever lands
  // first wins — and it re-executes a changed init, so re-posting after
  // a session replacement delivers the new source.
  const postInit = React.useCallback(() => {
    const frame = frameRef.current;
    const current = sessionRef.current;
    frame?.contentWindow?.postMessage(buildPluginWebviewInit(current.source, current.pluginId), "*");
  }, []);

  // A replaced session for the same pluginId must re-deliver its
  // source even if the frame is not remounted: the frame re-executes
  // a changed init and ignores an identical one, so posting here is
  // safe on mount too (a pre-load post is dropped; load / ready re-post).
  React.useEffect(() => {
    postInit();
  }, [session.source, postInit]);

  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const frame = frameRef.current;
      // Only the frame itself may call in — a message from any other
      // window is not a plugin call.
      if (!frame || event.source !== frame.contentWindow) return;
      const data = event.data as PluginFrameMessage | null;
      if (!data || typeof data.type !== "string") return;
      // The frame's script has loaded and is waiting for its init.
      if (data.type === PLUGIN_WEBVIEW_READY_TYPE) {
        readyRef.current = true;
        setFrameState("ready");
        setFrameError(null);
        postInit();
        return;
      }
      // The delivered entry threw while running — show it, don't sit blank.
      if (data.type === PLUGIN_WEBVIEW_ERROR_TYPE && data.pluginId === sessionRef.current.pluginId) {
        setFrameState("error");
        setFrameError(`The plugin failed to start${data.error ? `: ${String(data.error).slice(0, 300)}` : "."}`);
        return;
      }
      if (data.type !== "titer-plugin-call" || data.pluginId !== sessionRef.current.pluginId) return;
      const { command, args, id } = data as PluginCallMessage;
      // Capture the plugin id with the call: an in-flight reply must
      // stamp the session the call came from, not whatever session is
      // current when the reply lands.
      const pluginId = sessionRef.current.pluginId;
      // The reply carries the denial kind with a denied call (2.0.17
      // L1): the frame names the rejection after it, so plugin code
      // can tell a denied permission from a down server instead of
      // taking its "could not reach" branch.
      const reply = (ok: boolean, result?: unknown, error?: string, errorKind?: string) =>
        frame.contentWindow?.postMessage(
          { type: "titer-plugin-result", pluginId, id, ok, result, error, errorKind },
          "*",
        );
      void interceptPluginCall(sessionRef.current, command, args, hostRef.current).then(
        (result) => reply(true, result),
        (err: unknown) =>
          reply(
            false,
            undefined,
            err instanceof Error ? err.message : String(err),
            isCapabilityDeniedError(err) ? CAPABILITY_DENIED_CODE : undefined,
          ),
      );
    };
    window.addEventListener("message", onMessage);
    // Cleanup drops the listener ONLY. The session is externally owned:
    // tearing it down here would let StrictMode's mount → cleanup →
    // remount kill it before the frame loads (seq 475).
    return () => {
      window.removeEventListener("message", onMessage);
    };
  }, [session.pluginId, postInit]);

  // Bounded startup: if the frame never announces ready (its bootstrap
  // never ran), report the panel as not started instead of leaving a
  // blank frame. Cleanup clears only the timer — never the session
  // (externally owned, see the header note).
  React.useEffect(() => {
    readyRef.current = false;
    setFrameState("loading");
    setFrameError(null);
    const timer = window.setTimeout(() => {
      if (readyRef.current) return;
      setFrameState("error");
      setFrameError(
        "The plugin panel did not start in time. The plugin may need to be re-enabled, or Titer restarted.",
      );
    }, PLUGIN_WEBVIEW_READY_TIMEOUT_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [session.pluginId, retryNonce]);

  // Retry remounts the frame (the key below includes the nonce) and
  // restarts the ready timer via the effect above.
  const retry = React.useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  return (
    <div className="flex h-full flex-col">
      {frameState === "error" ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-control p-3">
          <p className="text-regular text-support-red">{frameError ?? "The plugin panel did not start."}</p>
          <div>
            <Button onClick={retry}>Retry</Button>
          </div>
        </div>
      ) : (
        <iframe
          ref={frameRef}
          key={`${pluginWebviewFrameKey(session)}:${retryNonce}`}
          title={`Plugin ${session.pluginName}`}
          sandbox={PLUGIN_WEBVIEW_SANDBOX}
          src={PLUGIN_WEBVIEW_FRAME_URL}
          onLoad={postInit}
          className="min-h-0 w-full flex-1 border-0"
        />
      )}
    </div>
  );
}
