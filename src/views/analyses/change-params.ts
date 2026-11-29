// Change Parameters targets + the re-analysis guard (E7/E8/F6/F12).
//
// E8 shipped in seq 373 (the edit wizard + its entry points); what was still
// missing is E7 (no dialog when re-running a kind already performed on the
// table) and F12 (no way to change the parameters of an analysis plotted on
// a graph). These pure helpers are the shared core both surfaces use, so the
// menu, the sidebar and the dialog can never disagree about what is live.
import { META_ANALYSES } from ".";
import type { AnalysisPickerValue, AnalysisType } from "../../stats/types";
import type { ProjectNode } from "../../store/types";
import { sigAnalysisIdsOf } from "../graphs/significance-overlay";
import { canEditAnalysisParams } from "./wizards";

/** One live Change Parameters target: the analysis node, by its outline name. */
export type ChangeParamsTarget = { nodeId: string; label: string };

/** The concrete analysis types a picker value can resolve to — a meta entry
 *  (compare-many-groups, interpolate) expands to the tests its wizard can
 *  produce; any other value is already a concrete test. */
export function typesForPickerValue(picked: AnalysisPickerValue): AnalysisType[] {
  return META_ANALYSES[picked] ?? [picked as AnalysisType];
}

/** The first-party analyses of any of `types` already run on this table, in
 *  outline order (creation order — the last is the most recent). Plugin
 *  analyses have no `analysisType` and never match: they have no edit wizard,
 *  so the re-analysis dialog doesn't cover them. */
export function existingAnalysesFor(
  nodes: Record<string, ProjectNode>,
  childOrder: Record<string, string[]>,
  tableId: string,
  types: readonly AnalysisType[],
): ProjectNode[] {
  const wanted = new Set(types);
  return (childOrder[tableId] ?? [])
    .map((id) => nodes[id])
    .filter((n): n is ProjectNode => !!n && n.type === "analysis" && !!n.analysisType && wanted.has(n.analysisType));
}

/** The most recent of `candidates` whose parameters can be changed in the
 *  wizard (frozen, orphaned and wizard-less tests are not editable) — the
 *  one the re-analysis dialog offers to change. Undefined when none is. */
export function editableTarget(
  nodes: Record<string, ProjectNode>,
  candidates: readonly ProjectNode[],
): ProjectNode | undefined {
  for (let i = candidates.length - 1; i >= 0; i--) {
    const node = candidates[i];
    const parent = node.parentId ? nodes[node.parentId] : undefined;
    if (canEditAnalysisParams(node, parent?.data, parent?.tableType).editable) return node;
  }
  return undefined;
}

/** What Change Parameters can open from the active node:
 *  - an analysis node (a results sheet, F6): itself, when editable;
 *  - a graph node (F12): the analyses plotted on it (`sigAnalysisIds`) that
 *    are editable, in plotted order;
 *  - anything else: nothing.
 *  The menu and the sidebar both read this, so the entry is live exactly
 *  where the wizard can re-open something. */
export function changeParamsTargets(
  nodes: Record<string, ProjectNode>,
  activeNode: ProjectNode | undefined | null,
): ChangeParamsTarget[] {
  if (!activeNode) return [];
  if (activeNode.type === "analysis") {
    const parent = activeNode.parentId ? nodes[activeNode.parentId] : undefined;
    return canEditAnalysisParams(activeNode, parent?.data, parent?.tableType).editable
      ? [{ nodeId: activeNode.id, label: activeNode.name }]
      : [];
  }
  if (activeNode.type === "graph" && activeNode.graphOptions) {
    return sigAnalysisIdsOf(activeNode.graphOptions)
      .map((id) => nodes[id])
      .filter((n): n is ProjectNode => !!n && n.type === "analysis")
      .filter((n) => {
        const parent = n.parentId ? nodes[n.parentId] : undefined;
        return canEditAnalysisParams(n, parent?.data, parent?.tableType).editable;
      })
      .map((n) => ({ nodeId: n.id, label: n.name }));
  }
  return [];
}

/** Why the most recent existing analysis of a kind can't be changed — the
 *  note the re-analysis dialog shows when it offers only "Analyze again". */
export function uneditableReason(
  nodes: Record<string, ProjectNode>,
  candidates: readonly ProjectNode[],
): string | undefined {
  const last = candidates[candidates.length - 1];
  if (!last) return undefined;
  const parent = last.parentId ? nodes[last.parentId] : undefined;
  const { reason } = canEditAnalysisParams(last, parent?.data, parent?.tableType);
  return reason;
}
