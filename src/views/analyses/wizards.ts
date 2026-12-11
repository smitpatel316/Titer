// The questions each analysis asks before it runs, as Prism does: one question per
// step, each answer choosing the next question. A wizard only declares its questions
// and how the answers make the test's params; analysis-wizard.tsx asks them.
// A test without an entry here runs as soon as it is picked.
import { readTable } from "../../lib/dataset";
import type { AnalysisParams, AnalysisPickerValue, AnalysisType } from "../../stats/types";
import type { ProjectNode, TableData, TableType } from "../../store/types";
import { answersFromParams, type StoredParams, storedString, storedStrings } from "./wizards/params-to-answers";
import { wizardForAnalysis, type Wizard } from "./wizards/types";
import { COLUMN_WIZARDS } from "./wizards/column";
import { XY_WIZARDS } from "./wizards/xy";
import { CURVE_WIZARDS } from "./wizards/curves";
import { GROUPED_WIZARDS } from "./wizards/grouped";
import { MULTIPLE_WIZARDS } from "./wizards/multiple";

export type {
  Answer,
  Answers,
  Question,
  Wizard,
  ChecklistItem,
  AnalysisChecklist,
} from "./wizards/types";
export {
  parseUnknowns,
  parseExpectedValues,
  parseSpar,
  parseOptionalPositive,
  parseOptionalNumber,
  parseOptionalPositiveInteger,
  parseHookableNumber,
  parseHookableRequiredNumber,
  parseHookableBounds,
  parseHookableRequiredPositive,
  parseRequiredPositive,
  parseRequiredNonNegative,
  splitGroupLevels,
  parseGroupLevels,
  parseSelectTransformEquation,
  wizardForAnalysis,
} from "./wizards/types";
export { TRANSFORM_WIZARD, toggled, chosenSets, answersFor } from "./wizards/shared";
export { type ChecklistKey, CHECKLISTS, checklistFor, CHECKLIST_KEYS } from "./wizards/checklists";
export { answersFromParams } from "./wizards/params-to-answers";

export const WIZARDS: Partial<Record<AnalysisPickerValue, Wizard>> = {
  ...COLUMN_WIZARDS,
  ...XY_WIZARDS,
  ...CURVE_WIZARDS,
  ...GROUPED_WIZARDS,
  ...MULTIPLE_WIZARDS,
};

/** Whether the Change Parameters entry is live for this analysis node, and
 *  why not when it isn't — the same reasons the engine refuses (frozen,
 *  orphaned) plus the types no wizard can re-open yet, plus the wizards
 *  that ask nothing on this table (Issue 14). `tableData` is the parent
 *  table when the caller has it; without one the stored params stand in
 *  for it (see `wizardAsksNothing`). */
export function canEditAnalysisParams(
  node: Pick<ProjectNode, "analysisType" | "analysisParams" | "frozen" | "orphaned">,
  tableData?: TableData,
  tableType?: TableType,
): { editable: boolean; reason?: string } {
  if (node.frozen)
    return { editable: false, reason: "This analysis is frozen — unfreeze it to change its parameters." };
  if (node.orphaned)
    return {
      editable: false,
      reason: "This analysis is orphaned — its source table was deleted, so its parameters cannot be changed.",
    };
  if (wizardForAnalysis(node.analysisType, node.analysisParams) === null)
    return {
      editable: false,
      reason: "This test's parameters can't be changed in the wizard yet — run it again from the Analysis menu instead.",
    };
  if (wizardAsksNothing(node.analysisType, node.analysisParams, tableData, tableType))
    return {
      editable: false,
      reason: "This test asks no questions for this table, so there are no parameters to change.",
    };
  return { editable: true };
}

/** A stand-in table with one numeric column per data set the stored params
 *  name — enough for a wizard's questions to count the sets (`someSets`
 *  asks only above its minimum) when the real parent table isn't at hand.
 *  No stored sets means no sets at all, so the stand-in asks nothing. */
function proxyTableData(params: AnalysisParams | undefined): TableData {
  const p = (params ?? {}) as unknown as StoredParams;
  const names: string[] = [];
  const push = (v: unknown) => {
    if (typeof v === "string" && v !== "" && !names.includes(v)) names.push(v);
  };
  (storedStrings(p, "sets") ?? []).forEach(push);
  (storedStrings(p, "ys") ?? []).forEach(push);
  (storedStrings(p, "datasets") ?? []).forEach(push);
  push(storedString(p, "y"));
  push(storedString(p, "set"));
  push(storedString(p, "set1"));
  push(storedString(p, "set2"));
  return {
    columns: ["Title", ...names],
    rows: names.length === 0 ? [] : [["r1", ...names.map(() => "1")]],
  };
}

/** Whether the wizard for this analysis asks anything for the stored params
 *  on this table — the edit wizard would open on step 0 of an empty list
 *  when it doesn't (Issue 14: descriptive-statistics on a 1-column table
 *  asks nothing, yet Change Parameters stayed enabled and `Steps` read
 *  `q.kind` of `undefined`). The parent table is used when the caller has
 *  it; without one the stored params stand in for it (see `proxyTableData`),
 *  so the gate still answers from what the analysis actually ran on. An
 *  evaluation that throws can't prove a question exists, so it gates off
 *  rather than opening a wizard that would throw. */
function wizardAsksNothing(
  type: AnalysisType | undefined,
  params: AnalysisParams | undefined,
  tableData?: TableData,
  tableType?: TableType,
): boolean {
  if (!type) return false;
  const key = wizardForAnalysis(type, params);
  if (key === null) return false;
  const wizard = WIZARDS[key];
  if (!wizard) return false;
  try {
    const table = readTable(tableData ?? proxyTableData(params));
    const initial = answersFromParams(type, params ?? {}, table, tableType) ?? {};
    return wizard.questions(initial, table, tableType).filter((q) => q !== false).length === 0;
  } catch {
    return true;
  }
}
