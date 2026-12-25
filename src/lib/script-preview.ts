// Pure dry-run preview engine for Titer / Prism-style automation scripts (Roadmap A5-3).
//
// Runs `runScript` on a deep clone of `ScriptDoc` so the live project store is
// never mutated, and reports every created, modified, and deleted node plus all
// pending side effects (exports, file writes, saves) before user confirmation.
import { escapeMarkdown, stableEq } from "./project-diff";
import { runScript, type ScriptDoc, type ScriptEffect } from "./prism-script";
import type { ProjectNode } from "../store/types";

export interface ScriptPreviewNodeChange {
  id: string;
  kind: "created" | "modified" | "deleted";
  nodeType: string;
  name: string;
  renamedFrom?: string;
  details: string[];
}

export interface ScriptDryRunPreview {
  ok: boolean;
  stopped: boolean;
  errorLine?: number;
  errorMessage?: string;
  created: ScriptPreviewNodeChange[];
  modified: ScriptPreviewNodeChange[];
  deleted: ScriptPreviewNodeChange[];
  effects: ScriptEffect[];
  log: string[];
  summary: string;
  /** The would-be document — null when the script failed, so a caller can
   *  never apply a preview that did not run (sweep 173 B20). */
  previewDoc: ScriptDoc | null;
}

const clone = <T>(v: T): T => structuredClone(v);

function describeNodeDiff(before: ProjectNode, after: ProjectNode): string[] {
  const details: string[] = [];
  if (before.name !== after.name) details.push(`renamed "${before.name}" → "${after.name}"`);
  if (before.type !== after.type) details.push(`type ${before.type} → ${after.type}`);
  if (before.data !== undefined || after.data !== undefined) {
    const bRows = before.data?.rows ?? [];
    const aRows = after.data?.rows ?? [];
    if (bRows.length !== aRows.length) details.push(`rows ${bRows.length} → ${aRows.length}`);
    if (!stableEq(before.data?.columns, after.data?.columns)) details.push("columns changed");
    // Counted independently of the column change — the old else-if let a
    // column rename mask every cell edit under it (sweep 173 B20).
    let cellChanges = 0;
    const maxRows = Math.max(bRows.length, aRows.length);
    for (let r = 0; r < maxRows; r++) {
      const br = bRows[r] ?? [];
      const ar = aRows[r] ?? [];
      const maxCols = Math.max(br.length, ar.length);
      for (let c = 0; c < maxCols; c++) if ((br[c] ?? null) !== (ar[c] ?? null)) cellChanges++;
    }
    if (cellChanges > 0) details.push(`${cellChanges} cell value(s) changed`);
    const bData = (before.data ?? {}) as unknown as Record<string, unknown>;
    const aData = (after.data ?? {}) as unknown as Record<string, unknown>;
    for (const k of [...new Set([...Object.keys(bData), ...Object.keys(aData)])].sort()) {
      if (k === "rows" || k === "columns") continue;
      if (!stableEq(bData[k], aData[k])) details.push(`data.${k} changed`);
    }
  }
  const bRec = before as unknown as Record<string, unknown>;
  const aRec = after as unknown as Record<string, unknown>;
  const ignored = new Set(["id", "type", "name", "data"]);
  const keys = new Set([...Object.keys(bRec), ...Object.keys(aRec)]);
  for (const k of [...keys].sort()) {
    if (ignored.has(k)) continue;
    if (!stableEq(bRec[k], aRec[k])) details.push(`${k} changed`);
  }
  return details;
}

/** Execute a script in dry-run mode on a deep clone and diff all resulting changes. */
export function previewScriptExecution(
  doc: ScriptDoc,
  scriptText: string,
  files: Record<string, string> = {},
): ScriptDryRunPreview {
  const cloned = clone(doc);
  const res = runScript(cloned, scriptText, files);

  if (res.stopped) {
    const errLine = [...res.log].reverse().find((l) => /^Line \d+:/.test(l)) ?? res.log.at(-1) ?? "Script stopped.";
    const match = /^Line (\d+):\s*(.*)$/.exec(errLine);
    return {
      ok: false,
      stopped: true,
      ...(match ? { errorLine: Number(match[1]), errorMessage: match[2] } : { errorMessage: errLine }),
      created: [],
      modified: [],
      deleted: [],
      effects: [],
      log: res.log,
      summary: `Script failed${match ? ` at line ${match[1]}` : ""}: no changes will be applied.`,
      previewDoc: null,
    };
  }

  const created: ScriptPreviewNodeChange[] = [];
  const modified: ScriptPreviewNodeChange[] = [];
  const deleted: ScriptPreviewNodeChange[] = [];

  const allIds = Array.from(new Set([...Object.keys(doc.nodes), ...Object.keys(res.doc.nodes)])).sort();
  for (const id of allIds) {
    const before = doc.nodes[id];
    const after = res.doc.nodes[id];
    if (!before && after) {
      created.push({
        id,
        kind: "created",
        nodeType: after.type,
        name: after.name,
        details: [],
      });
    } else if (before && !after) {
      deleted.push({
        id,
        kind: "deleted",
        nodeType: before.type,
        name: before.name,
        details: [],
      });
    } else if (before && after) {
      const details = describeNodeDiff(before, after);
      if (details.length > 0) {
        modified.push({
          id,
          kind: "modified",
          nodeType: after.type,
          name: after.name,
          ...(before.name !== after.name ? { renamedFrom: before.name } : {}),
          details,
        });
      }
    }
  }

  const summary =
    `+${created.length} created, ~${modified.length} modified, -${deleted.length} deleted, ` +
    `${res.effects.length} pending effect(s).`;

  return {
    ok: true,
    stopped: false,
    created,
    modified,
    deleted,
    effects: res.effects,
    log: res.log,
    summary,
    previewDoc: res.doc,
  };
}

/** Format a script dry-run preview as Markdown for confirmation dialogs or AI chat. */
export function formatScriptPreviewMarkdown(preview: ScriptDryRunPreview): string {
  if (!preview.ok) {
    return [
      "# Script Dry-Run Preview — Error",
      "",
      preview.summary,
      "",
      preview.errorMessage ? `> ${escapeMarkdown(preview.errorMessage)}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const lines = ["# Script Dry-Run Preview", "", preview.summary];
  const pushSection = (title: string, items: ScriptPreviewNodeChange[]) => {
    if (items.length === 0) return;
    lines.push("", `## ${title}`, "");
    for (const item of items) {
      const extra = item.details.length
        ? ` — ${item.details.map(escapeMarkdown).join("; ")}`
        : "";
      lines.push(
        `- \`${escapeMarkdown(item.nodeType)}\` **${escapeMarkdown(item.name)}** (\`${escapeMarkdown(item.id)}\`)${extra}`,
      );
    }
  };

  pushSection("Created", preview.created);
  pushSection("Modified", preview.modified);
  pushSection("Deleted", preview.deleted);

  if (preview.effects.length > 0) {
    lines.push("", "## Pending Effects", "");
    for (const ef of preview.effects) {
      const target = "path" in ef ? ` → \`${escapeMarkdown(String(ef.path))}\`` : "";
      lines.push(`- \`${escapeMarkdown(ef.type)}\`${target}`);
    }
  }
  return lines.join("\n");
}
