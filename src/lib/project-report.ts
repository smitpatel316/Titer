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
  // Demote every level by two, capped at h6 (sweep 158): #### used
  // to stay #### — shallower than the demoted ### above it.
  return markdown
    .trimEnd()
    .replace(/^(#{1,6})(?=\s|$)/gm, (hashes) => "#".repeat(Math.min(6, hashes.length + 2)));
}

/** Escape a note's leading Markdown structure (sweep 157): a note line
 *  starting "# …", "> …" or "- …" is the user's text, not a heading,
 *  quote or list in the report. Applied per line; the backslash renders
 *  as the literal character. */
function escapeNoteText(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      // Sweep 158: indented code (4+ spaces / a tab) and raw HTML blocks
      // are structure too; a note line is the user's text. Dedent to
      // three spaces — a backslash inside an indented code block stays
      // literal — then escape the remainder's own structure.
      if (/^(?: {4}|\t)/.test(line)) {
        const rest = line.replace(/^\s+/, "");
        return rest ? `   ${escapeNoteText(rest)}` : line;
      }
      // Thematic breaks (***) / (___) and GFM table lines too.
      if (/^\s*(?:(?:\*\s*){3,}|(?:_\s*){3,}|\|)/.test(line)) {
        return line.replace(/^(\s*)(.)/, "$1\\$2");
      }
      if (/^\s*</.test(line)) return line.replace(/^(\s*)</, "$1\\<");
      if (/^\s*(?:#{1,6}(?:\s|$)|>|[-*+](?:\s|$))/.test(line)) {
        return line.replace(/^(\s*)([#>+\-*])/, "$1\\$2");
      }
      if (/^\s*\d+[.)]\s/.test(line)) {
        return line.replace(/^(\s*\d+)([.)])/, "$1\\$2");
      }
      if (/^\s*(?:```|~~~|---+\s*$|===+\s*$)/.test(line)) {
        return line.replace(/^(\s*)(.)/, "$1\\$2");
      }
      return line;
    })
    .join("\n");
}

/** A floating note's link, emitted safely (sweep 157): an autolink only
 *  when it is URL-like with no spaces/parens; anything else is plain
 *  parenthesised text with its parens escaped. */
function floatingLink(link: string | undefined): string {
  const text = link?.trim();
  if (!text) return "";
  // Sweep 158: a backslash in the URL breaks the autolink (it escapes
  // the closing >), so such links take the plain-text branch.
  if (/^(?:https?:\/\/|mailto:)[^\s()<>\\]+$/i.test(text)) return ` (<${text}>)`;
  return ` (${text.replace(/([\\()*_`[\]<>])/g, "\\$1")})`; // sweep 158: plain text, not Markdown
}

/** "Parent: **Name** (`id`)" material — the node's parent sheet, or
 *  _none_ / the dangling id when there is no parent node (sweep 157:
 *  same-named sheets must stay distinguishable in the report). */
/** An id inside backticks: a backtick or newline in a hand-edited id
 *  must not break out of the code span. */
function codeId(id: string): string {
  return id.replace(/[`\r\n]/g, "'");
}

function parentLabel(project: ProjectReportInput, node: ProjectNode): string {
  const parent = node.parentId ? project.nodes[node.parentId] : undefined;
  if (parent) return `**${mdCell(parent.name)}** (\`${codeId(parent.id)}\`)`;
  if (node.parentId) return `\`${codeId(node.parentId)}\` (missing)`;
  return "_none_";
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
      if (infoNotes) parts.push(escapeNoteText(infoNotes));
      const sheetNotes = node.notes?.trim();
      if (sheetNotes && sheetNotes !== infoNotes) parts.push(`**Sheet Notes:** ${escapeNoteText(sheetNotes)}`);
      if (parts.length === 1) parts.push("_Empty info sheet._");
      blocks.push(parts.join("\n\n"));
    }
    sections.push(blocks.join("\n\n"));
  }

  if (tables.length > 0) {
    const blocks: string[] = [
      "## Data Tables",
      "_Table cell values are not included in this report._",
    ];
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
      if (dataNotes) parts.push(`**Notes:** ${escapeNoteText(dataNotes)}`);
      const sheetNotes = node.notes?.trim();
      if (sheetNotes && sheetNotes !== dataNotes) parts.push(`**Sheet Notes:** ${escapeNoteText(sheetNotes)}`);
      blocks.push(parts.join("\n\n"));
    }
    sections.push(blocks.join("\n\n"));
  }

  if (analyses.length > 0) {
    const blocks: string[] = ["## Analysis Results"];
    for (const node of analyses) {
      const cached = node.cachedResult;
      const sheetNotes = node.notes?.trim();
      // Parent table + analysis id on every block (sweep 157), so two
      // same-named analyses on different tables stay distinguishable.
      const parentLine = `Parent table: ${parentLabel(project, node)} · Analysis ID: \`${codeId(node.id)}\``;
      if (!cached) {
        const parts = [
          `### ${mdCell(node.name)} (\`${codeId(node.id)}\`)`,
          parentLine,
          "Status: _not computed (no cached result stored)_",
        ];
        if (sheetNotes) parts.push(`**Sheet Notes:** ${escapeNoteText(sheetNotes)}`);
        blocks.push(parts.join("\n\n"));
        continue;
      }
      const err = cachedErrorOf(cached);
      if (err !== null) {
        const parts = [
          `### ${mdCell(node.name)} (\`${codeId(node.id)}\`)`,
          parentLine,
          `Status: **error** — ${err.replace(/\r?\n/g, " ").trim() || "unknown error"}`,
        ];
        if (sheetNotes) parts.push(`**Sheet Notes:** ${escapeNoteText(sheetNotes)}`);
        blocks.push(parts.join("\n\n"));
        continue;
      }
      const result = cached as AnalysisResult;
      const methods = node.analysisType
        ? methodsSentence(node.analysisType, node.analysisParams, result)
        : undefined;
      let md = demoteHeadings(formatAnalysisMarkdown(node.name, result, { methods }));
      const mdLines = md.split("\n");
      mdLines.splice(1, 0, "", parentLine);
      md = mdLines.join("\n");
      if (sheetNotes) md += `\n\n**Sheet Notes:** ${escapeNoteText(sheetNotes)}`;
      blocks.push(md);
    }
    sections.push(blocks.join("\n\n"));
  }

  // Graphs, figures and samples (sweep 157): counted in the inventory
  // before, now listed with type, parent and sheet notes like the rest.
  const sheetSection = (
    heading: string,
    list: ProjectNode[],
    metaFor: (node: ProjectNode) => string[],
  ): string => {
    const blocks: string[] = [heading];
    for (const node of list) {
      const parts: string[] = [
        `### ${mdCell(node.name)} (\`${codeId(node.id)}\`)`,
        [...metaFor(node), `Parent: ${parentLabel(project, node)}`].join(" · "),
      ];
      const sheetNotes = node.notes?.trim();
      if (sheetNotes) parts.push(`**Sheet Notes:** ${escapeNoteText(sheetNotes)}`);
      blocks.push(parts.join("\n\n"));
    }
    return blocks.join("\n\n");
  };
  if (graphs.length > 0) {
    sections.push(
      sheetSection("## Graphs", graphs, (node) => {
        const meta = [`Type: \`${node.graphType ?? "unknown"}\``];
        if (node.sourceTableIds?.length) {
          meta.push(
            `Also plots: ${node.sourceTableIds
              .map((id) => {
                const extra = project.nodes[id];
                return extra ? `**${mdCell(extra.name)}** (\`${codeId(id)}\`)` : `\`${codeId(id)}\``;
              })
              .join(", ")}`,
          );
        }
        if (node.frozen) meta.push("Frozen");
        return meta;
      }),
    );
  }
  if (figures.length > 0) {
    sections.push(
      sheetSection("## Figures", figures, (node) => {
        const meta = ["Type: `figure`", `Panels: ${node.panels?.length ?? 0}`];
        if (node.figureTitle?.trim()) meta.push(`Title: ${mdCell(node.figureTitle)}`);
        if (node.frozen) meta.push("Frozen");
        return meta;
      }),
    );
  }
  if (samples.length > 0) {
    sections.push(
      sheetSection("## Samples", samples, (node) => {
        const meta = ["Type: `sample`"];
        const sample = node.flowSample;
        if (sample) {
          meta.push(`Source: ${mdCell(sample.sourcePath)} (${mdCell(sample.sourceKind)})`);
          meta.push(`Events: ${sample.eventCount}`);
          if (sample.instrument?.trim()) meta.push(`Instrument: ${mdCell(sample.instrument)}`);
        }
        return meta;
      }),
    );
  }

  const floatingEntries: string[] = [];
  for (const node of ordered) {
    for (const note of node.floatingNotes ?? []) {
      const text = note.text.replace(/\r?\n/g, " ").trim();
      if (!text) continue;
      floatingEntries.push(
        `- **${mdCell(node.name)}:** ${escapeNoteText(text)}${floatingLink(note.link)}`,
      );
    }
  }
  if (floatingEntries.length > 0) {
    sections.push(["## Floating Notes", "", ...floatingEntries].join("\n"));
  }

  return sections.join("\n\n") + "\n";
}
