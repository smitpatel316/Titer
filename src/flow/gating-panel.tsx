// FlowJo track, seq 450 (F3): the gating-tree panel.
//
// A presentational React panel over a sample's gating tree: populations
// nested by parent, with create / rename / delete / reparent controls
// and per-population event counts when the caller supplies them. All
// edits go through the caller's callbacks (which run the pure tree
// operations in `src/flow/gating.ts` and record the new tree on the
// sample node) — this panel holds no state of its own beyond the rename
// draft and the new-population form. Gate geometry itself is drawn and
// dragged on the flow plot (the viewer overlay in `src/flow/viewer.ts`);
// this panel is the tree side of the gating UI.

import * as React from "react";
import { Button, Input } from "../ui/controls";
import type { FlowPopulationPredicate, FlowPopulationRef } from "./sample";

export interface GatingTreePanelProps {
  /** The sample's populations, in tree order. */
  populations: readonly FlowPopulationRef[];
  /** Event counts per population id, when the caller has evaluated the
   *  tree (Rust `flow_evaluate_gates` or the TS resolver). */
  counts?: ReadonlyMap<string, number>;
  /** The id of the population currently drawn / edited on the plot. */
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onCreate?: (population: FlowPopulationRef) => void;
  onRename?: (id: string, name: string) => void;
  onDelete?: (id: string) => void;
  onReparent?: (id: string, parentId: string | null) => void;
}

function depthOf(populations: readonly FlowPopulationRef[], id: string): number {
  let depth = 0;
  const seen = new Set<string>([id]);
  let cur = populations.find((p) => p.id === id);
  while (cur?.parentId != null && !seen.has(cur.parentId)) {
    seen.add(cur.parentId);
    depth++;
    cur = populations.find((p) => p.id === cur!.parentId);
  }
  return depth;
}

function predicateLabel(predicate: FlowPopulationPredicate | undefined): string {
  if (!predicate) return "all events";
  switch (predicate.kind) {
    case "range":
      return `${predicate.param} ${predicate.min ?? ""}–${predicate.max ?? ""}`;
    case "rect":
      return `rect ${predicate.xParam} ${predicate.xMin}–${predicate.xMax}, ${predicate.yParam} ${predicate.yMin}–${predicate.yMax}`;
    case "polygon":
      return `polygon ${predicate.xParam} × ${predicate.yParam} (${predicate.vertices.length} vertices)`;
    case "ellipse":
      return `ellipse ${predicate.xParam} × ${predicate.yParam}`;
    case "quadrant":
      return `${predicate.quadrant} (${predicate.xParam} ≥ ${predicate.xThreshold}, ${predicate.yParam} ≥ ${predicate.yThreshold})`;
    case "boolean":
      return `${predicate.op} (${predicate.populationIds.join(", ")})`;
  }
}

export function GatingTreePanel(props: GatingTreePanelProps): React.ReactElement {
  const { populations, counts, selectedId, onSelect, onCreate, onRename, onDelete, onReparent } = props;
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [newName, setNewName] = React.useState("");
  const [newParentId, setNewParentId] = React.useState<string>("");

  const startRename = (pop: FlowPopulationRef) => {
    setRenamingId(pop.id);
    setRenameDraft(pop.name);
  };
  const commitRename = () => {
    if (renamingId && renameDraft.trim()) onRename?.(renamingId, renameDraft.trim());
    setRenamingId(null);
  };
  const create = () => {
    if (!newName.trim()) return;
    const id = `pop-${crypto.randomUUID()}`;
    onCreate?.({
      id,
      name: newName.trim(),
      parentId: newParentId === "" ? null : newParentId,
    });
    setNewName("");
  };

  return (
    <section className="flex flex-col gap-2" aria-label="Gating tree">
      <h2 className="text-regular font-semibold">Gating tree</h2>
      {populations.length === 0 && <p className="text-secondary">Add a population to begin.</p>}
      <ul className="flex flex-col gap-2">
        {populations.map((pop) => (
          <li key={pop.id} className="flex flex-wrap items-center gap-2" style={{ marginLeft: Math.min(depthOf(populations, pop.id), 8) * 12 }}>
            <button
              type="button"
              aria-pressed={selectedId === pop.id}
              onClick={() => onSelect?.(pop.id)}
              style={{ fontWeight: selectedId === pop.id ? "bold" : "normal" }}
            >
              {pop.name}
            </button>{" "}
            <span>
              {predicateLabel(pop.predicate)}
              {counts?.has(pop.id) ? ` — ${counts.get(pop.id)} events` : ""}
            </span>{" "}
            {renamingId === pop.id ? (
              <span>
                <input value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} aria-label="Population name" />
                <button type="button" onClick={commitRename}>
                  Save
                </button>
              </span>
            ) : (
              <button type="button" onClick={() => startRename(pop)}>
                Rename
              </button>
            )}{" "}
            {onDelete && (
              <Button size="small" onClick={() => onDelete(pop.id)}>
                Delete
              </Button>
            )}
            {populations.length > 1 && (
              <select
                value={pop.parentId ?? ""}
                onChange={(e) => onReparent?.(pop.id, e.target.value === "" ? null : e.target.value)}
                aria-label={`Parent of ${pop.name}`}
              >
                <option value="">(root)</option>
                {populations
                  .filter((p) => p.id !== pop.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-56" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New population name" aria-label="New population name" />
        <select value={newParentId} onChange={(e) => setNewParentId(e.target.value)} aria-label="Parent of the new population">
          <option value="">(root)</option>
          {populations.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Button type="button" onClick={create} disabled={!newName.trim()}>
          Add population
        </Button>
      </div>
    </section>
  );
}
