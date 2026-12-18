// "Data sets…" (seq 309): a table's data sets — its columns, or a grouped
// table's groups, an XY table's Y data sets, a nested table's groups —
// listed with reorder (up/down), add (a new empty set) and remove (with
// confirm). Removing a set an analysis depends on warns first; on confirm
// the analysis becomes orphaned per the existing orphan handling (frozen
// results, re-point via seq 242). The last set can't go. Reordering moves
// the set's columns, so the table and every graph built from it follow.
import * as React from "react";
import { ArrowDownIcon, ArrowUpIcon, PlusIcon } from "@phosphor-icons/react";
import { Button, Select } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import type { GraphType, ProjectNode } from "../store/types";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { confirmDelete } from "../native";
import { addDataSet, dataSetGraphOptions, dataSetsOf, dependentAnalyses, graphsShowingDataSet, removeDataSet, reorderColumnOrder, reorderDataSet, setValueCount } from "../lib/dataset-manager";
import { GRAPH_OPTIONS_BY_TABLE, newGraphOptions } from "../views/graphs";

/** Where a named data set sits in the latest list, or -1 when it is
 *  already gone. The removal confirm resolves asynchronously, so the
 *  set is re-located by name at apply time (see `remove` below): an
 *  index captured before the confirm can point at a different set —
 *  or resurrect a removed one — if the list moved meanwhile. */
export function removalIndexForName(sets: readonly { name: string }[], name: string): number {
  return sets.findIndex((s) => s.name === name);
}

/** Where the captured set sits in the latest list, by identity not
 *  just name (sweep 133): duplicate names are legal, and first-match
 *  by name removed the wrong twin when the list moved during the
 *  confirm. The column signature pins the twin; a name-only match
 *  stands only when it is unique. -1 = gone or ambiguous. */
export function removalIndexForSet(
  sets: readonly { name: string; columns: readonly number[] }[],
  captured: { name: string; columns: readonly number[] },
): number {
  const sameColumns = (a: readonly number[], b: readonly number[]) =>
    a.length === b.length && a.every((c, i) => c === b[i]);
  const exact = sets.findIndex((s) => s.name === captured.name && sameColumns(s.columns, captured.columns));
  if (exact >= 0) return exact;
  const named = sets.flatMap((s, i) => (s.name === captured.name ? [i] : []));
  return named.length === 1 ? named[0] : -1;
}

export function DataSetsDialog({ open, node, onClose }: { open: boolean; node: ProjectNode; onClose: () => void }) {
  const data = node.data!;
  const type = node.tableType ?? "column";
  const { nodes, childOrder } = useProjectStore();
  const { updateTable, removeDataSet: removeDataSetAction, createGraph } = useProjectActions();
  const sets = dataSetsOf(data, type);
  const [selected, setSelected] = React.useState(0);
  // One removal at a time: a second invocation while the confirm is in
  // flight would queue a second confirm behind the dialog gate and then
  // apply a second removal from the same pre-confirm snapshot. The ref
  // mirrors the latest data/sets so the apply step can re-locate the
  // named set instead of trusting the index captured at click time.
  const [removing, setRemoving] = React.useState(false);
  const removingRef = React.useRef(false);
  // Sweep 133: the snapshot carries the table's identity too — the
  // dialog outlives a table switch, and pairing the captured
  // node.id with another table's latest data removed a set from
  // the wrong table (or wrote one table's data into another).
  const latestRef = React.useRef({ data, sets, nodeId: node.id, type, nodes, frozen: node.frozen });
  latestRef.current = { data, sets, nodeId: node.id, type, nodes, frozen: node.frozen };
  // The graph type a one-graph-per-data-set creation starts from (seq 354):
  // the first type this table offers, changed in the footer picker. Types
  // that cannot show one set alone (they pick their own columns, or a
  // Multiple Variables scatter whose pair the `sets` filter never
  // reaches) are not offered here — `dataSetGraphOptions` initializes
  // the selectors those types actually read instead.
  const offered = (GRAPH_OPTIONS_BY_TABLE[type] ?? []).filter(
    (o) => dataSetGraphOptions(o.value, type, data, sets[Math.min(selected, sets.length - 1)]?.name ?? "", {} as never) !== null,
  );
  const [pickedType, setGraphType] = React.useState<GraphType | undefined>(undefined);
  // The pick sticks only while this table offers it (the dialog outlives a
  // table switch); otherwise the first offered type stands in.
  const graphType = offered.some((o) => o.value === pickedType) ? pickedType : offered[0]?.value;
  // A fresh open starts on the first set; a set removed from under the
  // dialog (by another path) clamps the selection to what is left.
  React.useEffect(() => {
    if (open) setSelected(0);
  }, [open]);
  const at = Math.min(selected, sets.length - 1);
  const frozen = node.frozen;
  const move = (from: number, to: number) => {
    if (frozen || removingRef.current) return;
    // TITER-588 follow-up 2: the permutation travels with the edit, so the
    // analyses pinned by column index follow the moved columns (followTable
    // remaps their yColumn) instead of keeping the old slot.
    const order = reorderColumnOrder(data, type, from, to);
    if (!order) return;
    updateTable(node.id, reorderDataSet(data, type, from, to), "Reorder Data Sets", { permuted: order });
    setSelected(to);
  };
  const add = () => {
    if (frozen || removingRef.current) return;
    const next = addDataSet(data, type);
    updateTable(node.id, next, "Add Data Set");
    setSelected(sets.length);
  };
  const remove = async () => {
    if (frozen || removingRef.current) return;
    const set = sets[at];
    if (!set) return;
    if (sets.length <= 1) return; // the button is disabled; the lib refuses too
    // Sweep 133: capture the table identity with the set. The
    // confirm queues behind the dialog gate, so by apply time the
    // dialog may show another table, the set may have gained
    // dependents/values the confirm never named, or a duplicate
    // name may make first-match remove the wrong twin.
    const capturedNodeId = node.id;
    const capturedType = type;
    const capturedSet = { name: set.name, columns: [...set.columns] };
    removingRef.current = true;
    setRemoving(true);
    try {
      // Confirm against the latest snapshot, and re-confirm if the
      // stakes grew while a confirm was queued (bounded: a list
      // that keeps growing under us aborts instead of chasing it).
      let confirmedDependents = new Set<string>();
      let confirmedValues = 0;
      for (let attempt = 0; attempt < 3; attempt++) {
        const before = latestRef.current;
        if (before.nodeId !== capturedNodeId || before.type !== capturedType) return;
        const idxBefore = removalIndexForSet(before.sets, capturedSet);
        if (idxBefore < 0) return;
        const dependents = dependentAnalyses(before.nodes, capturedNodeId, capturedSet.name);
        const values = setValueCount(before.data, before.sets[idxBefore]);
        const grew =
          dependents.some((n) => !confirmedDependents.has(n.id)) || values > confirmedValues;
        if (attempt > 0 && !grew) break;
        if (dependents.length > 0) {
          const names = dependents.map((n) => `“${n.name}”`).join(", ");
          if (
            !(await confirmDelete(
              `Remove data set “${capturedSet.name}”?`,
              `${names} ${dependents.length > 1 ? "run" : "runs"} on this data set. The orphaned ${dependents.length > 1 ? "results are" : "result is"} kept as ${dependents.length > 1 ? "they are" : "it is"}, frozen, and can be re-pointed to another table. You can undo this.`,
            ))
          )
            return;
        } else if (values > 0) {
          if (
            !(await confirmDelete(
              `Remove data set “${capturedSet.name}”?`,
              `Its ${values} value${values > 1 ? "s" : ""} will be deleted too. You can undo this.`,
            ))
          )
            return;
        } else if (attempt > 0) {
          break;
        }
        confirmedDependents = new Set(dependents.map((n) => n.id));
        confirmedValues = values;
        if (dependents.length === 0 && values === 0) break;
        if (attempt === 2) {
          // Still growing after two re-confirms: abort rather than
          // remove on a confirm that never named the final stakes.
          const after = latestRef.current;
          if (after.nodeId !== capturedNodeId || after.type !== capturedType) return;
          const idxAfter = removalIndexForSet(after.sets, capturedSet);
          if (idxAfter < 0) return;
          const nowDeps = dependentAnalyses(after.nodes, capturedNodeId, capturedSet.name);
          if (
            nowDeps.some((n) => !confirmedDependents.has(n.id)) ||
            setValueCount(after.data, after.sets[idxAfter]) > confirmedValues
          )
            return;
        }
      }
      // Apply against the latest snapshot, re-located by identity:
      // the captured `data`/`at` predate the confirm's await, and a
      // table switch in between aborts instead of cross-writing.
      const latest = latestRef.current;
      // Sweep 134: a table frozen while the confirm queued must not
      // lose a set — frozen was only checked at click time.
      if (latest.nodeId !== capturedNodeId || latest.type !== capturedType || latest.frozen) return;
      const idx = removalIndexForSet(latest.sets, capturedSet);
      if (idx < 0) return;
      const removed = removeDataSet(latest.data, capturedType, idx);
      if ("error" in removed) return; // the last set: refused, with its reason
      removeDataSetAction(capturedNodeId, removed.data, capturedSet.name, "Remove Data Set");
      setSelected(Math.max(0, idx - 1));
    } finally {
      removingRef.current = false;
      setRemoving(false);
    }
  };
  // One graph per data set (seq 354): a fresh graph showing only the
  // selected set, so it can be styled and exported on its own. Existing
  // graphs are untouched — many graphs per data set stays legal; this is
  // the guided way to get a graph of one's own.
  const graphThisSet = () => {
    const set = sets[at];
    if (frozen || removingRef.current || !set || !graphType) return;
    const options = dataSetGraphOptions(graphType, type, data, set.name, newGraphOptions(graphType, data.errorFormat));
    if (!options) return; // the type cannot show this set alone (filtered out above)
    createGraph(node.id, graphType, options);
    onClose();
  };
  return (
    <Dialog
      open={open}
      onClose={removing ? undefined : onClose}
      title={`Data Sets — ${node.name}`}
      description="Reorder the table's data sets, add a new empty one, or remove one. Graphs built from this table follow the order."
    >
      <div className="flex flex-col gap-1">
        {sets.map((set, i) => {
          const values = setValueCount(data, set);
          const dependents = dependentAnalyses(nodes, node.id, set.name);
          const shownIn = graphsShowingDataSet(nodes, childOrder, node.id, set.name).length;
          return (
            <div
              key={`${set.name}:${set.columns[0]}`}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-regular ${
                i === at ? "bg-control font-medium" : "hover:bg-control"
              }`}
            >
              <button
                type="button"
                disabled={removing}
                onClick={() => setSelected(i)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <span className="flex-1 truncate">{set.name}</span>
                <span className="text-small text-secondary">
                  {set.columns.length > 1 ? `${set.columns.length} columns` : "1 column"}
                  {values > 0 ? ` · ${values} value${values > 1 ? "s" : ""}` : " · empty"}
                  {dependents.length > 0
                    ? ` · used by ${dependents.map((n) => `“${n.name}”`).join(", ")}`
                    : ""}
                  {shownIn > 0 ? ` · in ${shownIn} graph${shownIn > 1 ? "s" : ""}` : ""}
                </span>
              </button>
              <span className="flex gap-1">
                <Button
                  size="icon"
                  aria-label={`Move ${set.name} up`}
                  disabled={frozen || removing || i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUpIcon className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  aria-label={`Move ${set.name} down`}
                  disabled={frozen || removing || i === sets.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDownIcon className="size-3.5" />
                </Button>
              </span>
            </div>
          );
        })}
      </div>
      {sets.length <= 1 && (
        <p className="text-small text-secondary">
          “{sets[0]?.name}” is the table's last data set — a table keeps at least one, so it can't be removed. Add
          another data set first, or delete the table itself.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={add} disabled={frozen || removing}>
          <PlusIcon className="size-3.5" /> Add Data Set
        </Button>
        <Button onClick={() => void remove()} disabled={frozen || sets.length <= 1 || !sets[at] || removing}>
          Remove
        </Button>
        <span className="flex-1" />
        {offered.length > 0 && (
          <>
            <Select
              ariaLabel="Graph type for this data set"
              value={graphType ?? offered[0].value}
              options={offered}
              onChange={(v) => setGraphType(v)}
            />
            <Button onClick={graphThisSet} disabled={frozen || removing || !sets[at] || !graphType}>
              Graph this Data Set
            </Button>
          </>
        )}
      </div>
      {offered.length > 0 && (
        <p className="text-small text-secondary">
          A data set may appear in several graphs. “Graph this Data Set” makes a new graph showing only the
          selected one, so it can be styled and exported on its own.
        </p>
      )}
    </Dialog>
  );
}
