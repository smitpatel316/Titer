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
import { readFlowPredicate, type FlowPopulationPredicate, type FlowPopulationRef } from "./sample";

export interface GatingTreePanelProps {
  /** The sample's populations, in tree order. */
  populations: readonly FlowPopulationRef[];
  /** Event counts per population id, when the caller has evaluated the
   *  tree (Rust `flow_evaluate_gates` or the TS resolver). */
  counts?: ReadonlyMap<string, number>;
  /** Count + % of parent + % of total per population id, when the
   *  caller evaluated the tree over the loaded events. */
  stats?: ReadonlyMap<string, { count: number; pctParent: number; pctTotal: number }>;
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
    case "quadrant": {
      // The inequalities follow the predicate itself (gating.ts):
      // Q1 is x≥, y≥; Q2 x<, y≥; Q3 x<, y<; Q4 x≥, y<.
      const xOp = predicate.quadrant === "Q1" || predicate.quadrant === "Q4" ? "≥" : "<";
      const yOp = predicate.quadrant === "Q1" || predicate.quadrant === "Q2" ? "≥" : "<";
      return `${predicate.quadrant} (${predicate.xParam} ${xOp} ${predicate.xThreshold}, ${predicate.yParam} ${yOp} ${predicate.yThreshold})`;
    }
    case "boolean":
      return `${predicate.op} (${predicate.populationIds.join(", ")})`;
  }
}

export function GatingTreePanel(props: GatingTreePanelProps): React.ReactElement {
  const { populations, counts, stats, selectedId, onSelect, onCreate, onRename, onDelete, onReparent } = props;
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
          <li
            key={pop.id}
            className="flex flex-wrap items-center gap-2"
            style={{ marginLeft: Math.min(depthOf(populations, pop.id), 8) * 12 }}
          >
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
              {stats?.has(pop.id)
                ? ` — ${stats.get(pop.id)!.count.toLocaleString()} events · ${stats.get(pop.id)!.pctParent.toFixed(1)}% of parent · ${stats.get(pop.id)!.pctTotal.toFixed(1)}% of total`
                : counts?.has(pop.id)
                  ? ` — ${counts.get(pop.id)} events`
                  : ""}
            </span>{" "}
            {renamingId === pop.id ? (
              <span>
                <input
                  value={renameDraft}
                  onChange={(e) => setRenameDraft(e.target.value)}
                  aria-label="Population name"
                />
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
        <Input
          className="max-w-56"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New population name"
          aria-label="New population name"
        />
        <select
          value={newParentId}
          onChange={(e) => setNewParentId(e.target.value)}
          aria-label="Parent of the new population"
        >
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

const GATE_SHAPES = [
  ["range", "Range"],
  ["rect", "Rectangle"],
  ["polygon", "Polygon"],
  ["ellipse", "Ellipse"],
  ["quadrant", "Quadrant"],
  ["boolean", "Boolean"],
  ["all", "All events from parent"],
] as const;

type GateShape = (typeof GATE_SHAPES)[number][0];

const NUMBER_FIELDS = {
  range: [
    ["min", "Minimum"],
    ["max", "Maximum"],
  ],
  rect: [
    ["xMin", "X minimum"],
    ["xMax", "X maximum"],
    ["yMin", "Y minimum"],
    ["yMax", "Y maximum"],
  ],
  ellipse: [
    ["cx", "Center X"],
    ["cy", "Center Y"],
    ["rx", "Radius X"],
    ["ry", "Radius Y"],
    ["rotation", "Rotation (degrees)"],
  ],
  quadrant: [
    ["xThreshold", "X threshold"],
    ["yThreshold", "Y threshold"],
  ],
  polygon: [],
  boolean: [],
  all: [],
} as const;

const usesAxes = (shape: GateShape) => shape !== "range" && shape !== "boolean" && shape !== "all";

function parseVertices(input: string): number[][] {
  return input
    .trim()
    .split(/\r?\n/)
    .map((line) =>
      line
        .trim()
        .split(/\s*,\s*/)
        .map((value) => (value === "" ? NaN : Number(value))),
    );
}

export function FlowGateEditor({
  parameters,
  population,
  populations,
  onSave,
}: {
  parameters: readonly { name: string }[];
  population: FlowPopulationRef;
  populations: readonly FlowPopulationRef[];
  onSave: (predicate: FlowPopulationPredicate | undefined) => void;
}) {
  const [shape, setShape] = React.useState<GateShape>(population.predicate?.kind ?? "range");
  const [draft, setDraft] = React.useState<Record<string, string>>(() => ({
    param: parameters[0]?.name ?? "",
    xParam: parameters[0]?.name ?? "",
    yParam: parameters[1]?.name ?? "",
    op: "and",
    quadrant: "Q1",
    ...Object.fromEntries(
      Object.entries(population.predicate ?? {}).flatMap(([key, value]) =>
        typeof value === "string" || typeof value === "number" ? [[key, String(value)]] : [],
      ),
    ),
  }));
  const [vertices, setVertices] = React.useState(() =>
    population.predicate?.kind === "polygon"
      ? population.predicate.vertices.map(([x, y]) => `${x}, ${y}`).join("\n")
      : "",
  );
  const [operands, setOperands] = React.useState(() =>
    population.predicate?.kind === "boolean" ? population.predicate.populationIds : [],
  );
  const operandsAvailable = populations.filter(({ id }) => id !== population.id);
  const set = (key: string, value: string) => setDraft((previous) => ({ ...previous, [key]: value }));
  const fields = NUMBER_FIELDS[shape];
  const numberOptions = Object.fromEntries(fields.map(([key]) => [key, draft[key] ? Number(draft[key]) : undefined]));
  const predicate = readFlowPredicate({
    ...draft,
    ...numberOptions,
    kind: shape,
    vertices: shape === "polygon" ? parseVertices(vertices) : undefined,
    populationIds: operands,
  });
  const validParameters = usesAxes(shape)
    ? parameters.some(({ name }) => draft.xParam === name) && parameters.some(({ name }) => draft.yParam === name)
    : shape !== "range" || parameters.some(({ name }) => draft.param === name);
  const validRange =
    shape !== "range" ||
    (predicate?.kind === "range" &&
      (predicate.min !== undefined || predicate.max !== undefined) &&
      (predicate.min === undefined || predicate.max === undefined || predicate.min < predicate.max));
  const valid = shape === "all" || (predicate !== undefined && validParameters && validRange);
  const parameterPicker = (key: string, label: string) => (
    <label className="grid gap-1 text-small">
      {label}
      <select value={draft[key]} onChange={(event) => set(key, event.currentTarget.value)}>
        <option value="">Choose a parameter</option>
        {parameters.map(({ name }) => (
          <option key={name}>{name}</option>
        ))}
      </select>
    </label>
  );
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(predicate);
      }}
    >
      <label className="grid gap-1 text-small">
        Gate shape
        <select value={shape} onChange={(event) => setShape(event.currentTarget.value as GateShape)}>
          {GATE_SHAPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {shape === "range" && parameterPicker("param", "Gate parameter")}
      {usesAxes(shape) && (
        <>
          {parameterPicker("xParam", "X parameter")}
          {parameterPicker("yParam", "Y parameter")}
        </>
      )}
      {fields.map(([key, label]) => (
        <label key={key} className="grid w-28 gap-1 text-small">
          {label}
          <Input
            type="number"
            step="any"
            value={draft[key] ?? ""}
            onChange={(event) => set(key, event.currentTarget.value)}
          />
        </label>
      ))}
      {shape === "polygon" && (
        <label className="grid gap-1 text-small">
          Vertices (x, y, one pair per line)
          <textarea rows={4} value={vertices} onChange={(event) => setVertices(event.currentTarget.value)} />
        </label>
      )}
      {shape === "quadrant" && (
        <label className="grid gap-1 text-small">
          Quadrant
          <select value={draft.quadrant} onChange={(event) => set("quadrant", event.currentTarget.value)}>
            {["Q1", "Q2", "Q3", "Q4"].map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      )}
      {shape === "boolean" && (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="text-small">Combine populations</legend>
          <select
            aria-label="Boolean operation"
            value={draft.op}
            onChange={(event) => set("op", event.currentTarget.value)}
          >
            <option value="and">All of</option>
            <option value="or">Any of</option>
            <option value="not">Exclude</option>
          </select>
          {operandsAvailable.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-1 text-small">
              <input
                type="checkbox"
                checked={operands.includes(id)}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setOperands((previous) => (checked ? [...previous, id] : previous.filter((value) => value !== id)));
                }}
              />
              {name}
            </label>
          ))}
        </fieldset>
      )}
      <Button type="submit" disabled={!valid}>
        {shape === "range" ? "Save range gate" : "Save gate"}
      </Button>
    </form>
  );
}
