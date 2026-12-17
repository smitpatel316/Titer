// Internal only. Identity and grants come from the invoking adapter, never job arguments.
export type Principal = "ui" | "mcp" | "plugin" | "workflow";
export type Operation =
  | "create-table"
  | "run-analysis"
  | "read-table"
  | "write-analysis"
  | "update-table"
  | "create-graph"
  | "create-figure"
  | "export";

export interface OperationContext {
  readonly principal: Principal;
  readonly parent?: Principal;
  readonly projectId: string;
  readonly expectedRevision: number;
  readonly correlationId: string;
  readonly signal?: AbortSignal;
  readonly grantedCapabilities: readonly Operation[];
  readonly current: () => { projectId: string; revision: number };
}

export function operationContext(
  principal: Principal,
  current: OperationContext["current"],
  correlationId: string,
  grants: readonly Operation[],
  signal?: AbortSignal,
): OperationContext {
  const { projectId, revision } = current();
  return Object.freeze({
    principal,
    current,
    projectId,
    expectedRevision: revision,
    correlationId,
    grantedCapabilities: Object.freeze([...grants]),
    signal,
  });
}

export function workflowContext(parent: OperationContext): OperationContext {
  return Object.freeze({ ...parent, parent: parent.principal, principal: "workflow" as const });
}

// Revision-sensitive actions (snapshot, import) must abort on any edit.
// A multi-step workflow can advance its own revision, but cannot change tabs.
export function requireOperation(ctx: OperationContext, operation: Operation, exact = false) {
  if (ctx.signal?.aborted) throw new Error("Operation cancelled.");
  if (!ctx.grantedCapabilities.includes(operation)) throw new Error("Operation not granted: " + operation);
  const now = ctx.current();
  if (now.projectId !== ctx.projectId || (exact && now.revision !== ctx.expectedRevision)) {
    throw new Error("The project changed. Return to the original project and try again.");
  }
}
