// The flow graph's own controls, on the graph (Smit hands-on QA Dec 18
// 2026): the X/Y parameter selectors and the gate tools were nowhere
// visible — the pickers hid in the Format panel and the rectangle tool
// was an annotation shape that gated nothing. This bar floats over the
// desk above the graph, beside the drawing (annotation) bar, with text
// labels and tooltips so a gate tool can never be mistaken for a shape.
import * as React from "react";
import { cn } from "../../ui/controls";
import { FLOW_GATE_TOOLS, type FlowGateTool } from "../../flow/gate-draw";

export function FlowGraphBar({
  params,
  xParam,
  yParam,
  histogram,
  gateTool,
  onXParam,
  onYParam,
  onGateTool,
}: {
  params: string[];
  xParam?: string;
  yParam?: string;
  /** A histogram plots one parameter and takes no 2-D gate. */
  histogram: boolean;
  gateTool: FlowGateTool | null;
  onXParam: (param: string) => void;
  onYParam: (param: string) => void;
  onGateTool: (tool: FlowGateTool | null) => void;
}) {
  if (!params.length) return null;
  const selectClass =
    "h-7 rounded-md border border-separator bg-surface px-1.5 text-small text-primary";
  return (
    <div
      role="toolbar"
      aria-label="Flow graph"
      className="flex flex-wrap items-center justify-center gap-2 rounded-lg border border-separator bg-surface px-2 py-1 shadow-sheet"
    >
      <label className="flex items-center gap-1 text-small text-secondary">
        X
        <select
          aria-label="Graph X parameter"
          title="X parameter — the parameter plotted on the X axis"
          className={selectClass}
          value={xParam ?? ""}
          onChange={(e) => onXParam(e.target.value)}
        >
          {params.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      {!histogram && (
        <label className="flex items-center gap-1 text-small text-secondary">
          Y
          <select
            aria-label="Graph Y parameter"
            title="Y parameter — the parameter plotted on the Y axis"
            className={selectClass}
            value={yParam ?? ""}
            onChange={(e) => onYParam(e.target.value)}
          >
            {params.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </label>
      )}
      {!histogram && (
        <>
          <span aria-hidden="true" className="h-5 w-px bg-separator" />
          {FLOW_GATE_TOOLS.map(({ tool, label, tooltip }) => (
            <button
              key={tool}
              type="button"
              title={tooltip}
              aria-label={label}
              aria-pressed={gateTool === tool}
              className={cn(
                "h-7 rounded-md px-2 text-small whitespace-nowrap text-secondary hover:bg-control",
                gateTool === tool && "bg-control text-primary ring-1 ring-accent",
              )}
              onClick={() => onGateTool(gateTool === tool ? null : tool)}
            >
              {label}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
