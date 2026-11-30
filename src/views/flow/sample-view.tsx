// A flow sample's sheet (seq 450): what the sample is, its parameters and
// its gated populations, and the flow graphs it can plot. The events
// themselves are never listed — they live in the event store, and a sheet
// that printed them would be a second copy of the data.
import * as React from "react";
import { Button } from "../../ui/controls";
import { useProjectActions } from "../../store/use-project-store";
import type { ProjectNode } from "../../store/types";
import { FLOW_GRAPH_OPTIONS } from "../graphs";
import { isFlowEnabled, subscribeFlowEnabled } from "../../flow/feature-flag";
import { exportFcs, fcsExportFileName } from "../../flow/fcs-export";
import { listSamples } from "../../flow/store";
import { pickSavePath } from "../../native";
import { readFlowSample, type FlowPopulationPredicate } from "../../flow/sample";

/** One gate, in words. */
function describePredicate(p: FlowPopulationPredicate): string {
  switch (p.kind) {
    case "range":
      return `${p.param} in [${p.min ?? "−∞"}, ${p.max ?? "∞"})`;
    case "rect":
      return `${p.xParam} × ${p.yParam} box [${p.xMin}, ${p.xMax}] × [${p.yMin}, ${p.yMax}]`;
    case "polygon":
      return `${p.xParam} × ${p.yParam} polygon (${p.vertices.length} vertices)`;
    case "ellipse":
      return `${p.xParam} × ${p.yParam} ellipse at (${p.cx}, ${p.cy})`;
    case "quadrant":
      return `${p.xParam} × ${p.yParam} ${p.quadrant}`;
    case "boolean":
      return `${p.op}(${p.populationIds.join(", ")})`;
  }
}

export function SampleView({ node }: { node: ProjectNode }) {
  const { createGraph, openSelector } = useProjectActions();
  const ref = readFlowSample(node.flowSample);
  // The toggle lives in Preferences; read live, so a flip elsewhere is
  // reflected here.
  const flowOn = React.useSyncExternalStore(subscribeFlowEnabled, isFlowEnabled, isFlowEnabled);
  if (!ref) {
    return (
      <div className="flex flex-col gap-2 p-6">
        <h1 className="text-regular font-semibold">{node.name}</h1>
        <p className="text-regular text-secondary">This sample&rsquo;s reference couldn&rsquo;t be read.</p>
      </div>
    );
  }
  const loaded = listSamples().includes(ref.sampleId);
  const populations = ref.gating?.populations ?? [];
  // FCS export (seq 635): the gated population to write, or the whole
  // sample — the file name follows the choice.
  const [exportPopulationId, setExportPopulationId] = React.useState("");
  const [exportNote, setExportNote] = React.useState<string | null>(null);
  const doExportFcs = async () => {
    const population = populations.find((p) => p.id === exportPopulationId) ?? null;
    const suggested = fcsExportFileName(ref.name, population?.name ?? null);
    const picked = await pickSavePath("Export as FCS", suggested, "FCS file", "fcs");
    if (!picked) return;
    try {
      const out = await exportFcs({
        sampleId: ref.sampleId,
        populationId: population?.id ?? null,
        populations,
        path: picked,
        name: suggested,
        parameters: ref.parameters,
        sourceFluorochromes: ref.compensation?.fluorochromes ?? null,
        sourceSpillover: ref.compensation?.spillover ?? null,
      });
      setExportNote(
        `Exported ${out.eventCount.toLocaleString()} of ${out.totalEvents.toLocaleString()} events to ${out.path}.`,
      );
    } catch (e) {
      setExportNote(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <div className="flex flex-col gap-5 overflow-auto p-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-regular font-semibold">{ref.name}</h1>
        <p className="text-small text-secondary">
          {ref.eventCount.toLocaleString()} events
          {ref.sourcePath ? ` · ${ref.sourcePath}` : ""}
          {ref.instrument ? ` · ${ref.instrument}` : ""}
          {ref.acquiredAt ? ` · ${ref.acquiredAt}` : ""}
        </p>
        <p className="text-small text-secondary">
          {loaded ? "Events loaded — its graphs draw live." : "Events not loaded — import its FCS file again to draw it."}
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-regular font-semibold">Parameters</h2>
        <div className="flex flex-col gap-1">
          {ref.parameters.map((p) => (
            <p key={p.name} className="text-regular">
              {p.name}
              {p.stain ? <span className="text-secondary"> · {p.stain}</span> : null}
              {p.range ? <span className="text-secondary"> · range {p.range.toLocaleString()}</span> : null}
            </p>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-regular font-semibold">Populations</h2>
        {populations.length === 0 ? (
          <p className="text-regular text-secondary">No gated populations yet — the whole sample is the root.</p>
        ) : (
          <div className="flex flex-col gap-1">
            {populations.map((p) => (
              <p key={p.id} className="text-regular">
                {p.name}
                {p.predicate ? <span className="text-secondary"> · {describePredicate(p.predicate)}</span> : null}
              </p>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-regular font-semibold">Export</h2>
        {flowOn ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="text-regular"
                value={exportPopulationId}
                onChange={(e) => setExportPopulationId(e.target.value)}
                aria-label="Population to export"
              >
                <option value="">Whole sample</option>
                {populations.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
              <Button variant="ghost" onClick={() => void doExportFcs()}>
                Export as FCS
              </Button>
            </div>
            {exportNote ? <p className="text-regular text-secondary">{exportNote}</p> : null}
          </div>
        ) : (
          <p className="text-regular text-secondary">
            FlowJo is off — turn it on in Preferences to export this sample.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h2 className="text-regular font-semibold">New flow graph</h2>
        {flowOn ? (
          <div className="flex flex-wrap gap-2">
            {FLOW_GRAPH_OPTIONS.map((o) => (
              <Button key={o.value} variant="ghost" onClick={() => void createGraph(node.id, o.value)}>
                {o.label}
              </Button>
            ))}
            <Button
              variant="ghost"
              onClick={() => openSelector({ kind: "new-graph", tableId: node.id })}
            >
              New Graph…
            </Button>
          </div>
        ) : (
          <p className="text-regular text-secondary">
            FlowJo is off — turn it on in Preferences to plot this sample.
          </p>
        )}
      </div>
    </div>
  );
}
