// A flow sample's sheet (seq 450): what the sample is, its parameters and
// its gated populations, and the flow graphs it can plot. The events
// themselves are never listed — they live in the event store, and a sheet
// that printed them would be a second copy of the data.
import * as React from "react";
import { Button, Input } from "../../ui/controls";
import { useProjectActions, useProjectStore } from "../../store/use-project-store";
import type { ProjectNode } from "../../store/types";
import { FLOW_GRAPH_OPTIONS } from "../graphs";
import { isFlowEnabled, subscribeFlowEnabled } from "../../flow/feature-flag";
import { exportFcs, fcsExportFileName } from "../../flow/fcs-export";
import { listSamples } from "../../flow/store";
import { confirmDelete, pickSavePath } from "../../native";
import { readFlowSample, type FlowPopulationRef, type FlowSampleRef } from "../../flow/sample";
import { GatingTreePanel } from "../../flow/gating-panel";
import { createPopulation, deletePopulation, renamePopulation, reparentPopulation, setPopulationPredicate, validateGatingTree } from "../../flow/gating";

export function SampleView({ node }: { node: ProjectNode }) {
  const ref = readFlowSample(node.flowSample);
  if (!ref) {
    return (
      <div className="flex flex-col gap-2 p-6">
        <h1 className="text-regular font-semibold">{node.name}</h1>
        <p className="text-regular text-secondary">This sample&rsquo;s reference couldn&rsquo;t be read.</p>
      </div>
    );
  }
  return <FlowSampleSheet key={node.id} nodeId={node.id} sample={ref} />;
}

function FlowSampleSheet({ nodeId, sample: ref }: { nodeId: string; sample: FlowSampleRef }) {
  const { createGraph, openSelector, updateFlowSampleGating } = useProjectActions();
  const { get } = useProjectStore();
  const flowOn = React.useSyncExternalStore(subscribeFlowEnabled, isFlowEnabled, isFlowEnabled);
  const loaded = listSamples().includes(ref.sampleId);
  const populations = ref.gating?.populations ?? [];
  // FCS export (seq 635): the gated population to write, or the whole
  // sample — the file name follows the choice.
  const [exportPopulationId, setExportPopulationId] = React.useState("");
  const [exportNote, setExportNote] = React.useState<string | null>(null);
  const [gateError, setGateError] = React.useState<string | null>(null);
  const selectedPopulation = populations.find((population) => population.id === exportPopulationId);
  const editTree = (change: (tree: readonly FlowPopulationRef[]) => FlowPopulationRef[]) => {
    const current = readFlowSample(get().nodes[nodeId]?.flowSample);
    if (!current) return;
    try {
      const next = change(current.gating?.populations ?? []);
      validateGatingTree(next);
      updateFlowSampleGating(nodeId, { populations: next });
      setGateError(null);
      if (!next.some((population) => population.id === exportPopulationId)) setExportPopulationId("");
    } catch (error) {
      setGateError(error instanceof Error ? error.message : String(error));
    }
  };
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
      {flowOn && (
        <div className="flex flex-col gap-2">
          <GatingTreePanel
            populations={populations}
            selectedId={exportPopulationId}
            onSelect={setExportPopulationId}
            onCreate={(population) => editTree((tree) => createPopulation(tree, population))}
            onRename={(id, name) => editTree((tree) => renamePopulation(tree, id, name))}
            onReparent={(id, parentId) => editTree((tree) => reparentPopulation(tree, id, parentId))}
            onDelete={async (id) => {
              if (await confirmDelete("Delete population?", "Its descendants will also be deleted.")) {
                editTree((tree) => deletePopulation(tree, id));
              }
            }}
          />
          {selectedPopulation && (!selectedPopulation.predicate || selectedPopulation.predicate.kind === "range") && (
            <RangeGateEditor
              key={selectedPopulation.id + JSON.stringify(selectedPopulation.predicate)}
              parameters={ref.parameters}
              population={selectedPopulation}
              onSave={(param, min, max) => editTree((tree) => setPopulationPredicate(
                tree,
                selectedPopulation.id,
                { kind: "range", param, min, max },
              ))}
            />
          )}
          {gateError && <p role="alert" className="text-regular text-support-orange">{gateError}</p>}
        </div>
      )}
      <div className="flex flex-col gap-2">
        <h2 className="text-regular font-semibold">Export</h2>
        {flowOn ? (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <select
                className="text-regular"
                value={selectedPopulation?.id ?? ""}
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
              <Button key={o.value} variant="ghost" onClick={() => void createGraph(nodeId, o.value)}>
                {o.label}
              </Button>
            ))}
            <Button
              variant="ghost"
              onClick={() => openSelector({ kind: "new-graph", tableId: nodeId })}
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

function RangeGateEditor({ parameters, population, onSave }: {
  parameters: FlowSampleRef["parameters"];
  population: FlowPopulationRef;
  onSave: (param: string, min: number | undefined, max: number | undefined) => void;
}) {
  const range = population.predicate?.kind === "range" ? population.predicate : undefined;
  const [param, setParam] = React.useState(range?.param ?? parameters[0]?.name ?? "");
  const [lower, setLower] = React.useState(range?.min?.toString() ?? "");
  const [upper, setUpper] = React.useState(range?.max?.toString() ?? "");
  const min = lower === "" ? undefined : Number(lower);
  const max = upper === "" ? undefined : Number(upper);
  const valid = parameters.some((parameter) => parameter.name === param)
    && (min !== undefined || max !== undefined)
    && (min === undefined || Number.isFinite(min))
    && (max === undefined || Number.isFinite(max))
    && (min === undefined || max === undefined || min < max);
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
      event.preventDefault();
      if (valid) onSave(param, min, max);
    }}>
      <label className="grid gap-1 text-small">
        Gate parameter
        <select value={param} onChange={(event) => setParam(event.target.value)}>
          {parameters.map(({ name }) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <label className="grid w-24 gap-1 text-small">
        Minimum
        <Input type="number" step="any" value={lower} onChange={(event) => setLower(event.target.value)} />
      </label>
      <label className="grid w-24 gap-1 text-small">
        Maximum
        <Input type="number" step="any" value={upper} onChange={(event) => setUpper(event.target.value)} />
      </label>
      <Button type="submit" disabled={!valid}>Save range gate</Button>
    </form>
  );
}
