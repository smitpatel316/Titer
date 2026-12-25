// Pure dry-run preview engine for Titer / Prism-style automation scripts (Roadmap A5-3).
//
// Runs `runScript` on a deep clone of `ScriptDoc` so the live project store is
// never mutated, and reports every created, modified, and deleted node plus all
// pending side effects (exports, file writes, saves) before user confirmation.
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
  previewDoc: ScriptDoc;
}

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const stableEq = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

function describeNodeDiff(before: ProjectNode, after: ProjectNode): string[] {
  const details: string[] = [];
  if (before.name !== after.name) details.push(`renamed "${before.name}" → "${after.name}"`);
  if (before.type === "table" && after.type === "table") {
    const bRows = before.data?.rows.length ?? 0;
    const aRows = after.data?.rows.length ?? 0;
    if (bRows !== aRows) details.push(`rows ${bRows} → ${aRows}`);
    if (!stableEq(before.data?.columns, after.data?.columns)) details.push("columns changed");
    else if (!stableEq(before.data?.rows, after.data?.rows)) details.push("cell values changed");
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
      previewDoc: clone(doc),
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
      preview.errorMessage ? `> ${preview.errorMessage}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }

  const lines = ["# Script Dry-Run Preview", "", preview.summary];
  const pushSection = (title: string, items: ScriptPreviewNodeChange[]) => {
    if (items.length === 0) return;
    lines.push("", `## ${title}`, "");
    for (const item of items) {
      const extra = item.details.length ? ` — ${item.details.join("; ")}` : "";
      lines.push(`- \`${item.nodeType}\` **${item.name}** (\`${item.id}\`)${extra}`);
    }
  };

  pushSection("Created", preview.created);
  pushSection("Modified", preview.modified);
  pushSection("Deleted", preview.deleted);

  if (preview.effects.length > 0) {
    lines.push("", "## Pending Effects", "");
    for (const ef of preview.effects) {
      const target = "path" in ef ? ` → \`${ef.path}\`` : "";
      lines.push(`- \`${ef.type}\`${target}`);
    }
  }
  return lines.join("\n");
}
