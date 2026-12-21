// Pure GitHub-Flavored Markdown report builder for an entire Titer project.
// Walks nodes in sidebar order (plus any unreferenced nodes sorted by id),
// reuses `formatAnalysisMarkdown` and `methodsSentence` for computed results,
// and keeps every table/heading cleanly escaped for pasting into notebooks or PRs.
import type { AnalysisResult } from "../stats/types";
import type { ProjectNode } from "../store/types";
import { methodsSentence } from "./copy-methods";
import { formatAnalysisMarkdown, mdCell, mdTable } from "./results-markdown";

export interface ProjectReportInput {
  filePath?: string | null;
  nodes: Record<string, ProjectNode>;
  rootOrder: string[];
  childOrder: Record<string, string[]>;
}

export interface ProjectReportOptions {
  /** Override the top-level report heading (defaults to file basename or "Untitled Project"). */
  title?: string;
}

function projectTitle(project: ProjectReportInput, options: ProjectReportOptions): string {
  const explicit = options.title?.trim();
  if (explicit) return explicit;
  const path = project.filePath?.trim();
  if (path) {
    const base = path.split(/[\\/]/).pop()?.trim();
    if (base) return base;
  }
  return "Untitled Project";
}

function orderProjectNodes(project: ProjectReportInput): ProjectNode[] {
  const ordered: ProjectNode[] = [];
  const seen = new Set<string>();
  const push = (id: string) => {
    if (seen.has(id)) return;
    const node = project.nodes[id];
    if (!node) return;
    seen.add(id);
    ordered.push(node);
  };

  for (const rootId of project.rootOrder) {
    push(rootId);
    for (const childId of project.childOrder[rootId] ?? []) push(childId);
  }

  const remaining = Object.keys(project.nodes)
    .filter((id) => !seen.has(id))
    .sort();
  for (const id of remaining) push(id);
  return ordered;
}

function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

function demoteHeadings(markdown: string): string {
  return markdown
    .trimEnd()
    .replace(/^### /gm, "##### ")
    .replace(/^## /gm, "#### ")
    .replace(/^# /gm, "### ");
}

function cachedErrorOf(cached: unknown): string | null {
  if (typeof cached === "object" && cached !== null && "error" in cached) {
    const err = (cached as { error?: unknown }).error;
    if (typeof err === "string") return err;
  }
  return null;
}

/** Format an entire Titer project as a GitHub-Flavored Markdown report. */
export function formatProjectReportMarkdown(
  project: ProjectReportInput,
  options: ProjectReportOptions = {},
): string {
  const ordered = orderProjectNodes(project);
  const title = projectTitle(project, options).replace(/\r?\n/g, " ");
  const sections: string[] = [`# ${mdCell(title)}`]; // sweep 157: escape like the CLI report

  const tables = ordered.filter((n) => n.type === "table");
  const analyses = ordered.filter((n) => n.type === "analysis");
  const graphs = ordered.filter((n) => n.type === "graph");
  const figures = ordered.filter((n) => n.type === "figure");
  const infos = ordered.filter((n) => n.type === "info");
  const samples = ordered.filter((n) => n.type === "sample");

  const counts = [
    plural(tables.length, "table"),
    plural(analyses.length, "analysis", "analyses"),
    plural(graphs.length, "graph"),
    plural(figures.length, "figure"),
    plural(infos.length, "info sheet"),
  ];
  if (samples.length > 0) counts.push(plural(samples.length, "sample"));
  sections.push(`**Inventory:** ${counts.join(", ")}`);

  if (ordered.length === 0) {
    sections.push("_Empty project._");
    return sections.join("\n\n") + "\n";
  }

  if (infos.length > 0) {
    const blocks: string[] = ["## Info Sheets"];
    for (const node of infos) {
      const parts: string[] = [`### ${mdCell(node.name)}`];
      const constants = node.info?.constants ?? [];
      if (constants.length > 0) {
        const hasNotes = constants.some((c) => Boolean(c.notes?.trim()));
        const headers = hasNotes ? ["Name", "Value", "Notes"] : ["Name", "Value"];
        const rows = constants.map((c) => (hasNotes ? [c.name, c.value, c.notes ?? ""] : [c.name, c.value]));
        parts.push(mdTable(headers, rows).join("\n"));
      }
      const infoNotes = node.info?.notes?.trim();
      if (infoNotes) parts.push(infoNotes);
      const sheetNotes = node.notes?.trim();
      if (sheetNotes && sheetNotes !== infoNotes) parts.push(`**Sheet Notes:** ${sheetNotes}`);
      if (parts.length === 1) parts.push("_Empty info sheet._");
      blocks.push(parts.join("\n\n"));
    }
    sections.push(blocks.join("\n\n"));
  }

  if (tables.length > 0) {
    const blocks: string[] = ["## Data Tables"];
    for (const node of tables) {
      const parts: string[] = [`### ${mdCell(node.name)}`];
      const cols = node.data?.columns ?? [];
      const rows = node.data?.rows ?? [];
      const meta = [
        `Type: \`${node.tableType ?? "unknown"}\``,
        `Dimensions: ${rows.length} × ${cols.length}`,
      ];
      if (node.frozen) meta.push("Frozen");
      parts.push(meta.join(" · "));
      if (cols.length > 0) {
        parts.push(`**Columns:** ${cols.map((c) => mdCell(c)).join(", ")}`);
      }
      const dataNotes = node.data?.notes?.trim();
      if (dataNotes) parts.push(`**Notes:** ${dataNotes}`);
      const sheetNotes = node.notes?.trim();
      if (sheetNotes && sheetNotes !== dataNotes) parts.push(`**Sheet Notes:** ${sheetNotes}`);
      blocks.push(parts.join("\n\n"));
    }
    sections.push(blocks.join("\n\n"));
  }

  if (analyses.length > 0) {
    const blocks: string[] = ["## Analysis Results"];
    for (const node of analyses) {
      const cached = node.cachedResult;
      const sheetNotes = node.notes?.trim();
      if (!cached) {
        const parts = [
          `### ${mdCell(node.name)} (\`${node.id}\`)`,
          "Status: _not computed (no cached result stored)_",
        ];
        if (sheetNotes) parts.push(`**Sheet Notes:** ${sheetNotes}`);
        blocks.push(parts.join("\n\n"));
        continue;
      }
      const err = cachedErrorOf(cached);
      if (err !== null) {
        const parts = [
          `### ${mdCell(node.name)} (\`${node.id}\`)`,
          `Status: **error** — ${err.replace(/\r?\n/g, " ").trim() || "unknown error"}`,
        ];
        if (sheetNotes) parts.push(`**Sheet Notes:** ${sheetNotes}`);
        blocks.push(parts.join("\n\n"));
        continue;
      }
      const result = cached as AnalysisResult;
      const methods = node.analysisType
        ? methodsSentence(node.analysisType, node.analysisParams, result)
        : undefined;
      let md = demoteHeadings(formatAnalysisMarkdown(node.name, result, { methods }));
      if (sheetNotes) md += `\n\n**Sheet Notes:** ${sheetNotes}`;
      blocks.push(md);
    }
    sections.push(blocks.join("\n\n"));
  }

  const floatingEntries: string[] = [];
  for (const node of ordered) {
    for (const note of node.floatingNotes ?? []) {
      const text = note.text.replace(/\r?\n/g, " ").trim();
      if (!text) continue;
      const link = note.link?.trim() ? ` (${note.link.trim()})` : "";
      floatingEntries.push(`- **${mdCell(node.name)}:** ${text}${link}`);
    }
  }
  if (floatingEntries.length > 0) {
    sections.push(["## Floating Notes", "", ...floatingEntries].join("\n"));
  }

  return sections.join("\n\n") + "\n";
}
