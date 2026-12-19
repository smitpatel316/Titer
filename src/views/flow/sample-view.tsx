// A flow sample's sheet (seq 450): what the sample is, its parameters and
// its gated populations, and the flow graphs it can plot. The events
// themselves are never listed — they live in the event store, and a sheet
// that printed them would be a second copy of the data.
import * as React from "react";
import { Button } from "../../ui/controls";
import { useProjectActions, useProjectStore } from "../../store/use-project-store";
import type { ProjectNode } from "../../store/types";
import { FLOW_GRAPH_OPTIONS } from "../graphs";
import { isFlowEnabled, subscribeFlowEnabled } from "../../flow/feature-flag";
import { exportFcs, fcsExportFileName } from "../../flow/fcs-export";
import { flowStoreVersion, getColumn, listSamples, subscribeFlowStore } from "../../flow/store";
import { computePopulationStats, resolvePopulationIndices } from "../../flow/stats";
import { confirmDelete, pickSavePath } from "../../native";
import { readFlowSample, type FlowPopulationRef, type FlowSampleRef } from "../../flow/sample";
import { FlowGateEditor, GatingTreePanel } from "../../flow/gating-panel";
import { executeReloadFlowSample } from "../../store/mcp-flow";
import { createPopulation, deletePopulation, renamePopulation, reparentPopulation, setPopulationPredicate, validateGatingTree } from "../../flow/gating";
import { AddFloatingNoteButton, FloatingNotesLayer } from "../../components/floating-notes";

export function SampleView({ node }: { node: ProjectNode }) {
  const ref = readFlowSample(node.flowSample);
  if (!ref) {
    return (
      <div className="relative flex flex-col gap-2 p-6">
        <h1 className="text-regular font-semibold">{node.name}</h1>
        <p className="text-regular text-secondary">This sample&rsquo;s reference couldn&rsquo;t be read.</p>
        {/* Notes still render here, so adding one must work here too
            (sweep 117) — every other sheet/branch offers the button. */}
        <AddFloatingNoteButton node={node} />
        <FloatingNotesLayer node={node} />
      </div>
    );
  }
  return <FlowSampleSheet key={node.id} node={node} sample={ref} />;
}

function FlowSampleSheet({ node, sample: ref }: { node: ProjectNode; sample: FlowSampleRef }) {
  const nodeId = node.id;
  const { createGraph, openSelector, updateFlowSampleGating } = useProjectActions();
  const { get } = useProjectStore();
  const flowOn = React.useSyncExternalStore(subscribeFlowEnabled, isFlowEnabled, isFlowEnabled);
  // Re-render when the import mirror lands the events in the viewer
  // store; without this the sheet claimed "not loaded" after import.
  const flowTick = React.useSyncExternalStore(subscribeFlowStore, flowStoreVersion, flowStoreVersion);
  const loaded = listSamples().includes(ref.sampleId);
  const populations = React.useMemo(() => ref.gating?.populations ?? [], [ref.gating]);
  // FCS export (seq 635): the gated population to write, or the whole
  // sample — the file name follows the choice.
  const [exportPopulationId, setExportPopulationId] = React.useState("");
  const [exportNote, setExportNote] = React.useState<string | null>(null);
  const [gateError, setGateError] = React.useState<string | null>(null);
  const [reloadNote, setReloadNote] = React.useState<string | null>(null);
  const [, setReloadTick] = React.useState(0);
  const selectedPopulation = populations.find((population) => population.id === exportPopulationId);
  // Population count / % of parent / % of total over the loaded
  // events, shown in the gating tree; unloaded, no invented numbers.
  const populationStats = React.useMemo(() => {
    // flowTick invalidates this memo when the viewer store lands new
    // events (the dep below); referencing it keeps the exhaustive-deps
    // lint satisfied without dropping the invalidation (CodeRabbit #425).
    void flowTick;
    if (!loaded || !populations.length) return undefined;
    try {
      const params = ref.parameters.map((p) => p.name);
      const cols = params.map((name) => getColumn(ref.sampleId, name));
      const indices = resolvePopulationIndices(cols, params, populations);
      return new Map(
        computePopulationStats(cols, params, populations, indices).map((s) => [
          s.id,
          { count: s.count, pctParent: s.pctParent, pctTotal: s.pctTotal },
        ]),
      );
    } catch {
      return undefined;
    }
  }, [loaded, populations, ref.parameters, ref.sampleId, flowTick]);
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
  // Save/reopen (FCS Lane C): a reopened project holds this reference,
  // its gates and its graphs but no events. Reload imports the recorded
  // FCS file under this sample's own id and reapplies compensation +
  // transforms, so the existing gates/graphs draw live again — instead
  // of minting a second sample they do not point at.
  const doReload = async () => {
    try {
      const out = await executeReloadFlowSample(
        { getState: () => get() as never, flush: () => new Promise((resolve) => setTimeout(resolve, 0)) },
        // The executor looks the node up by node id, which differs
        // from ref.sampleId when createFlowSample suffixed a
        // collision — passing the sample id reloaded the wrong
        // sample (or none) for exactly those samples (sweep 142).
        { sample_id: nodeId },
        nodeId,
      );
      const result = out.result as { event_count: number; warnings: string[] };
      setReloadNote(
        `Reloaded ${result.event_count.toLocaleString()} events from ${ref.sourcePath}.` +
          (result.warnings.length ? ` ${result.warnings.join(" ")}` : ""),
      );
      setReloadTick((tick) => tick + 1);
    } catch (e) {
      setReloadNote(`Reload failed: ${e instanceof Error ? e.message : String(e)}`);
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
        timeStep: ref.timeStep ?? null,
      });
      setExportNote(
        `Exported ${out.eventCount.toLocaleString()} of ${out.totalEvents.toLocaleString()} events to ${out.path}.`,
      );
    } catch (e) {
      setExportNote(`Export failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  return (
    <div className="relative flex flex-col gap-5 overflow-auto p-6">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-regular font-semibold">{ref.name}</h1>
          <AddFloatingNoteButton node={node} />
        </div>
        <p className="text-small text-secondary">
          {ref.eventCount.toLocaleString()} events
          {ref.sourcePath ? ` · ${ref.sourcePath}` : ""}
          {ref.instrument ? ` · ${ref.instrument}` : ""}
          {ref.acquiredAt ? ` · ${ref.acquiredAt}` : ""}
        </p>
        <p className="text-small text-secondary">
          {loaded
            ? "Events loaded — its graphs draw live."
            : flowOn
              ? "Events not loaded — reload them from its FCS file to draw its gates and graphs."
              : "Events not loaded — turn on the FlowJo module in Settings, then reload them from its FCS file."}
        </p>
        {!loaded && flowOn && (
          <div>
            <Button variant="ghost" onClick={() => void doReload()}>
              Reload events from FCS file
            </Button>
          </div>
        )}
        {reloadNote && <p className="text-small text-secondary">{reloadNote}</p>}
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
        <h2 className="text-regular font-semibold">Compensation</h2>
        {ref.compensation ? (
          <>
            <p className="text-small text-secondary">
              Spillover matrix from{" "}
              {ref.compensation.source === "file" ? "the FCS file" : ref.compensation.source} ·{" "}
              {ref.compensation.applied ? "applied to the stored events" : "not applied yet"}
            </p>
            <table className="w-fit text-small" aria-label="Spillover matrix">
              <thead>
                <tr>
                  <th className="pr-2 text-left font-semibold"> </th>
                  {ref.compensation.fluorochromes.map((name) => (
                    <th key={name} className="pr-2 text-left font-semibold">
                      {name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ref.compensation.spillover.map((row, r) => (
                  <tr key={ref.compensation!.fluorochromes[r]}>
                    <th className="pr-2 text-left font-semibold">{ref.compensation!.fluorochromes[r]}</th>
                    {row.map((value, c) => (
                      <td key={c} className="pr-2">
                        {value}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <p className="text-small text-secondary">No spillover matrix in this file.</p>
        )}
      </div>
      {flowOn && (
        <div className="flex flex-col gap-2">
          <GatingTreePanel
            populations={populations}
            stats={populationStats}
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
          {selectedPopulation && (
            <FlowGateEditor
              key={selectedPopulation.id + JSON.stringify(selectedPopulation.predicate)}
              parameters={ref.parameters}
              population={selectedPopulation}
              populations={populations}
              onSave={(predicate) => editTree((tree) => setPopulationPredicate(tree, selectedPopulation.id, predicate))}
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
      {/* Floating notes over the sheet, as on the info sheet: the layer
          covers this relative scroll container. */}
      <FloatingNotesLayer node={node} />
    </div>
  );
}
