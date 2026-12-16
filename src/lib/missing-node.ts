// The canonical missing-node message (seq 760): one core string for
// "there is no node of this kind with this id in this project", so
// the same failure reads the same on every MCP op and in a workflow
// step. Two envelopes share the core:
//   - plain:  `No table with id “t1” in this project.`
//     (handlers that throw a bare Error — the analyses family, and
//     workflow hosts surfacing a store miss to the engine)
//   - jobErr: `Job j1 (build-graph) has no table with id “t1” in
//     this project. …` (the dispatcher handlers' prefixed envelope;
//     a discovery hint may follow the core)
// The UI store reducer refuses a missing-parent create silently
// (state unchanged) — no message exists there to unify; the
// no-mutation half of the contract is pinned in
// tests/plane/equiv-staleness.ts.

/** The node kinds missing-id failures name. */
export type MissingNodeKind = "table" | "analysis" | "graph" | "figure" | "info sheet" | "node" | "sheet";

/** Plain-envelope core: `No <kind> with id “<id>” in this project.` */
export function missingNodeMessage(kind: MissingNodeKind, id: string): string {
  return `No ${kind} with id “${id}” in this project.`;
}

/** Job-envelope core (inside jobErr's `Job <id> (<action>) ` prefix):
 *  `has no <kind> with id “<id>” in this project.` */
export function missingNodeJobMessage(kind: MissingNodeKind, id: string): string {
  return `has no ${kind} with id “${id}” in this project.`;
}
