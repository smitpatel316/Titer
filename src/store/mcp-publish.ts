// Publishes this window's project to the Rust MCP server, so its read-only
// tools serve what is open — the same data the UI shows (see
// src-tauri/src/mcp.rs). The Rust side cannot read the TS store directly,
// so the frontend pushes a snapshot on every content change (debounced:
// typing a cell fires many revisions) and drops it when the window closes.
// A no-op where there is no native shell (web preview, tests).
import * as React from "react";
import { isNative, mcpPublishResult, mcpPublishSnapshot, mcpWithdrawResult } from "../native";
import type { DocumentState } from "./mcp-document";
import { useProjectStore } from "./use-project-store";

/** The snapshot payload for one publish: the fields Rust serves. Shared by
 *  the debounced publisher below and the immediate post-job publish
 *  (`publishMcpSnapshotNow`). */
function snapshotPayload(
  s: Pick<
    DocumentState,
    "filePath" | "revision" | "isDirty" | "nodes" | "rootOrder" | "childOrder" | "activeNodeId" | "openError" | "scripts" | "undoNotice"
  >,
) {
  return {
    filePath: s.filePath,
    revision: s.revision,
    // The cloud upload tools refuse a dirty project (L9): the snapshot
    // carries the flag so Rust can see it.
    isDirty: s.isDirty,
    nodes: s.nodes,
    rootOrder: s.rootOrder,
    childOrder: s.childOrder,
    activeNodeId: s.activeNodeId,
    // The project's saved scripts (seq 228), so the server can see what
    // the project runs on open/close and run one by its saved text.
    scripts: s.scripts ?? [],
    // A failed open, for `titer_open_project`: the window reports the same
    // message the GUI shows, so the server errors instead of reporting the
    // blank project it falls back to as a successful open.
    openError: s.openError ?? null,
    // Why undo history was shortened (L8), so a model client sees the
    // memory cap was hit instead of Undo silently stopping short.
    undoNotice: s.undoNotice ?? null,
  };
}

/** Publish this window's project to the Rust MCP server right now, without
 *  waiting out the 500 ms debounce — called after each completed MCP job
 *  (see store/mcp-dispatch.ts), so the next tool call sees post-job state
 *  instead of the pre-edit snapshot (v1.6 race fix). Never throws; a
 *  no-op where there is no native shell (web preview, tests). */
export function publishMcpSnapshotNow(
  s: Pick<
    DocumentState,
    "filePath" | "revision" | "isDirty" | "nodes" | "rootOrder" | "childOrder" | "activeNodeId" | "openError" | "scripts" | "undoNotice"
  >,
) {
  return mcpPublishSnapshot(snapshotPayload(s)).catch((err) => {
    console.warn("[titer/mcp-publish] publish failed:", err);
  });
}

export function useMcpSnapshotPublisher() {
  const store = useProjectStore();
  // The store value is memoised on the state, so it changes identity on
  // every content change (edits, reorders, loads) and on nothing else that
  // matters — the snapshot is read fresh through get() at publish time.
  React.useEffect(() => {
    if (!isNative) return;
    const timer = setTimeout(() => {
      const s = store.get();
      void mcpPublishSnapshot(snapshotPayload(s)).catch((err) => {
        console.warn("[titer/mcp-publish] publish failed:", err);
      });
    }, 500);
    return () => clearTimeout(timer);
  }, [store]);
  // A closed window's project leaves the server's list (its results go too).
  React.useEffect(
    () => () => {
      if (!isNative) return;
      void mcpPublishSnapshot({ closed: true }).catch((err) => {
        console.warn("[titer/mcp-publish] publish failed:", err);
      });
    },
    [],
  );
}

/** An analysis outcome, for `titer_read_results` — called by the analysis
 *  view when its run lands (success or error), and by the run-analysis job.
 *  Only results computed in this session are ever served; nothing is
 *  invented for an unrun analysis. Returns the publish promise so a job can
 *  await it: the result must be in the server's map before the job reports
 *  done (v1.6 F7). Never rejects. */
export function publishAnalysisResult(analysisId: string, outcome: unknown) {
  if (!isNative) return Promise.resolve();
  return mcpPublishResult(analysisId, outcome).catch((err) => {
    console.warn("[titer/mcp-publish] publish failed:", err);
  });
}

/** Withdraw `outcome` if the server still serves exactly it (sweep 129
 *  M3) — the run-analysis job's undo for a publish that turned stale or
 *  frozen while in flight. Never rejects, like the publish. */
export function withdrawAnalysisResult(analysisId: string, outcome: unknown) {
  if (!isNative) return Promise.resolve();
  return mcpWithdrawResult(analysisId, outcome).catch((err) => {
    console.warn("[titer/mcp-publish] withdraw failed:", err);
  });
}
