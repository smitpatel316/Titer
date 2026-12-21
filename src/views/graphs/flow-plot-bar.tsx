// The flow plot's own bar (Smit QA Dec 18): the X/Y parameter
// pickers, the population the plot is restricted to, and the gate
// tools — visible on the plot itself, not buried in the Format
// panel's Data section. A gate drawn with these tools becomes a
// population on the sample's gating tree (with its count and
// % of parent shown here); the drawing bar's rectangle stays an
// annotation, a different thing with a different name. Unified
// superset of the two Dec 18 bars (#421 ellipse + Graph X/Y labels,
// #423 population picker + stats): one bar, no duplicate controls.
import * as React from "react";
import { cn } from "../../ui/controls";
import { FLOW_GATE_TOOLS, populationPickerState, type FlowGateTool as GateToolKind } from "../../flow/gate-draw";

export type FlowGateTool = GateToolKind | null;

export interface FlowPopulationStat {
  id: string;
  name: string;
  count: number;
  pctParent: number;
  pctTotal: number;
}

export interface FlowPlotBarProps {
  /** The sample's parameter names, in file order. */
  params: readonly string[];
  xParam: string | undefined;
  yParam: string | undefined;
  /** A histogram plots one parameter; it gets no Y picker or gate tools. */
  isHistogram: boolean;
  populations: readonly { id: string; name: string; parentId?: string | null }[];
  populationId: string | undefined;
  /** Per-population count / % of parent / % of total, when the events
   *  are loaded and the tree evaluated. */
  stats?: readonly FlowPopulationStat[];
  gateTool: FlowGateTool;
  /** A 2-D gate on the plotted pair is actually drawn and draggable
   *  (loaded sample, pointer in hand) — only then the drag hint
   *  shows (sweep 157 B9). */
  canDragGate?: boolean;
  onXParam: (param: string) => void;
  onYParam: (param: string) => void;
  onPopulation: (id: string | undefined) => void;
  onGateTool: (tool: FlowGateTool) => void;
}

const pct = (v: number) => `${v.toFixed(1)}%`;

function Picker({
  label,
  ariaLabel,
  value,
  onChange,
  children,
}: {
  label: string;
  ariaLabel?: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-1 text-small">
      {label}
      <select
        aria-label={ariaLabel ?? label}
        className="text-regular"
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
      >
        {children}
      </select>
    </label>
  );
}

export function FlowPlotBar(props: FlowPlotBarProps): React.ReactElement {
  const { params, xParam, yParam, isHistogram, populations, populationId, stats, gateTool, canDragGate } = props;
  const picker = populationPickerState(populations, populationId);
  return (
    <div
      role="toolbar"
      aria-label="Flow plot"
      className="flex max-w-full flex-col items-center gap-1 rounded-lg border border-separator bg-surface px-2 py-1.5 shadow-sheet"
    >
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
        <Picker label="X" ariaLabel="Graph X parameter" value={xParam ?? ""} onChange={props.onXParam}>
          {params.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Picker>
        {!isHistogram && (
          <Picker label="Y" ariaLabel="Graph Y parameter" value={yParam ?? ""} onChange={props.onYParam}>
            {params.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </Picker>
        )}
        <Picker
          label="Population"
          value={picker.value}
          onChange={(id) => props.onPopulation(id || undefined)}
        >
          <option value="">All events</option>
          {/* The first root IS "All events" (Dec 20 QA: it showed
              twice) — the synthetic option above stands for it, and a
              saved populationId naming it normalizes to "" so the
              picker is not blank (sweep 157 B6). Additional roots
              stay listed. */}
          {picker.listed.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Picker>
        {!isHistogram && (
          <>
            {FLOW_GATE_TOOLS.map(({ tool, label, tooltip }) => (
              <button
                key={tool}
                type="button"
                title={tooltip}
                aria-label={label}
                aria-pressed={gateTool === tool}
                className={cn(
                  "rounded-md px-2 py-1 text-small whitespace-nowrap",
                  gateTool === tool ? "bg-control text-primary ring-1 ring-accent" : "text-secondary",
                )}
                onClick={() => props.onGateTool(gateTool === tool ? null : tool)}
              >
                {label}
              </button>
            ))}
          </>
        )}
      </div>
      {!gateTool && !isHistogram && canDragGate && (
        <p className="text-small text-secondary" role="status">
          Drag a gate to move it; drag its edge or corner to resize.
        </p>
      )}
      {gateTool && (
        <p className="text-small text-secondary" role="status">
          Drag on the plot to draw a {gateTool === "rect" ? "rectangle" : gateTool === "ellipse" ? "ellipse" : "polygon"} gate — it becomes a
          population{populationId ? " inside the selected population" : ""}, not an annotation.
        </p>
      )}
      {stats && stats.length > 0 && (
        <ul aria-label="Population statistics" className="flex flex-wrap justify-center gap-x-3 gap-y-0.5">
          {stats.map((s) => (
            <li key={s.id} className="text-small text-secondary">
              {s.name}: {s.count.toLocaleString()} events · {pct(s.pctParent)} of parent · {pct(s.pctTotal)} of
              total
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
