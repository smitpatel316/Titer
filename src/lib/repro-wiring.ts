// Shared wiring for the reproducibility libraries (sweep 173 B1, lane 2):
// RO-Crate / provenance export, project diff + selective merge, and the
// script dry-run preview were tested libraries with zero `src/` callers.
// This module holds the small pure pieces the File menu, the Compare
// dialog, the Run Script dialog and the MCP jobs all share, so the UI
// and the agent surface cannot drift apart.
import { parseProjectText } from "./project-file";
import {
  FOLDER_DECISION_ID,
  type NodeDiff,
  type ProjectDiffInput,
  type ProjectDiffReport,
  type SelectiveMergeDecision,
} from "./project-diff";
import { buildProjectProvenance, type ProvenanceProjectInput } from "./provenance";
import { buildRoCrateArchive } from "./ro-crate";

/** A project snapshot as the diff/merge libraries take it. */
export type ProjectSnapshot = ProjectDiffInput;

/** Read an incoming `.hlx` file's text into a diff snapshot. Throws a
 *  plain-language Error when the file is not a readable Titer project;
 *  parse warnings ride along so the caller can show them instead of
 *  silently diffing a repaired file. Only `.hlx` diffs: a Prism import
 *  mints fresh node ids, so node-by-node comparison against it would
 *  report every sheet as added + removed. */
export function parseIncomingProject(
  text: string,
  sourceName: string,
): { incoming: ProjectSnapshot; warnings: string[] } {
  let parsed: ReturnType<typeof parseProjectText>;
  try {
    parsed = parseProjectText(text);
  } catch {
    throw new Error(`“${sourceName}” is empty or isn't a valid Titer project.`);
  }
  if ("error" in parsed) throw new Error(`“${sourceName}”: ${parsed.error}`);
  const { nodes, rootOrder, childOrder, tableFolders } = parsed.project;
  return {
    incoming: {
      nodes,
      rootOrder,
      childOrder,
      ...(tableFolders?.length ? { tableFolders } : {}),
    },
    warnings: parsed.issues.map((issue) => issue.message),
  };
}

/** The Compare dialog's starting choices: take added and modified
 *  sheets from the other file, but never delete a sheet by default —
 *  a removal is the one decision that destroys local work, so it
 *  starts rejected and the user opts in per sheet. */
export function defaultMergeDecisions(report: ProjectDiffReport): SelectiveMergeDecision {
  const decisions: SelectiveMergeDecision = {};
  for (const node of report.nodes) {
    if (node.kind === "unchanged") continue;
    decisions[node.id] = node.kind === "removed" ? "reject" : "accept";
  }
  // Sweep 179 A1: the folder decision is a real choice in the dialog.
  // Accepting it takes the incoming folders wholesale, deletions
  // included, so when folders were removed it starts rejected like a
  // removed sheet; additions/renames start accepted.
  if (report.folderChanges) {
    decisions[FOLDER_DECISION_ID] =
      report.folderChanges.removed.length > 0 ? "reject" : "accept";
  }
  return decisions;
}

/** One changed sheet's diff, as short human bits for the Compare
 *  dialog list (the Markdown formatter is the agent-facing twin). */
export function describeNodeDiff(node: NodeDiff): string[] {
  const bits: string[] = [];
  if (node.renamedFrom !== undefined) bits.push(`renamed from “${node.renamedFrom}”`);
  if (node.addedColumns?.length) bits.push(`+${node.addedColumns.length} column(s): ${node.addedColumns.join(", ")}`);
  if (node.removedColumns?.length)
    bits.push(`-${node.removedColumns.length} column(s): ${node.removedColumns.join(", ")}`);
  const cellTotal = (node.cellDiffs?.length ?? 0) + (node.truncatedCells ?? 0);
  if (cellTotal > 0) bits.push(`${cellTotal} cell change(s)`);
  if (node.changedKeys?.length) bits.push(`changed: ${node.changedKeys.join(", ")}`);
  if (node.noteChanges) bits.push(`${node.noteChanges} note change(s)`);
  return bits;
}

/** The provenance manifest as the JSON text File ▸ Export Provenance
 *  Manifest writes (the same document an RO-Crate bundles as
 *  `provenance.json`). */
export async function provenanceJsonText(
  project: ProvenanceProjectInput,
  opts?: { generatedAt?: string; appVersion?: string },
): Promise<string> {
  const provenance = await buildProjectProvenance(project, opts);
  return `${JSON.stringify(provenance, null, 2)}\n`;
}

/** Build the RO-Crate archive bytes + file list for an export. The
 *  archive carries project.hlx, provenance.json, report.md and one
 *  canonical CSV per table, checksummed in ro-crate-metadata.json. */
export async function roCrateExport(
  project: ProvenanceProjectInput,
  opts?: { title?: string; description?: string; generatedAt?: string; appVersion?: string },
): Promise<{ bytes: Uint8Array; files: string[] }> {
  const { bytes, files } = await buildRoCrateArchive(project, opts);
  return { bytes, files };
}
