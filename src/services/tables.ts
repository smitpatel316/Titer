import type { ProjectNode, TableData, TableType } from "../store/types";
import type { ProjectState } from "../store/use-project-store";
import { requireOperation, type OperationContext } from "./context";

// The reducer owns naming, undo, exclusions and dependent invalidation.
// Never rebuild a table from just its rows and columns in a caller.
export function createTableOperation(
  id: string,
  tableType: TableType,
  data: TableData,
  name: string,
  releaseSource?: ProjectNode["releaseSource"],
  expectedProject?: ProjectState,
) {
  return { type: "createTable" as const, id, tableType, data, name, releaseSource, expectedProject };
}

export function insertTable<T>(
  create: (type: TableType, data: TableData, name: string) => T,
  type: TableType,
  data: TableData,
  name: string,
  context?: OperationContext,
) {
  if (context) requireOperation(context, "create-table");
  return create(type, data, name);
}

// Concurrent edits must never turn an unrelated new active sheet into a receipt.
export function createdTableId(
  returnedId: string | void,
  before: ReadonlySet<string>,
  after: Pick<ProjectState, "nodes" | "rootOrder" | "activeNodeId">,
) {
  const isNewTable = (id: string) => !before.has(id) && after.nodes[id]?.type === "table";
  if (returnedId) return isNewTable(returnedId) ? returnedId : undefined;
  const candidates = after.rootOrder.filter(isNewTable);
  return candidates.length === 1 ? candidates[0] : undefined;
}
