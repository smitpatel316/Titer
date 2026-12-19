// Headless flow work for the MCP dispatcher (seq 443, F1c; seq 447, F2a; seq 448, F2b; seq 449, F2c; F3-wsp):
// the `import-fcs` job, the `apply-flow-compensation` job, the `transform-flow-parameter` job, the `flow-population-stats` job and the
// `export-flow-workspace` job — the same
// shape as `mcp-document.ts`'s import jobs, minus everything a human
// does: no path picker, no prompts, no dialog. The Rust reader
// (`flow_import_fcs`) parses the FCS file into the event store; the
// compensation job applies a spillover matrix in the store and records
// it on the sample node. Summaries only — event arrays never cross here,
// and the MCP snapshot publish never carries them either (the sample node
// holds a reference, not data).
//
// Opt-in, off by default: the jobs refuse while the flow toggle is off,
// even if the `flow` allowlist group is enabled — the toggle is the
// module's switch, the group is the AI's permission.

import { buildFlowWorkspace, type WorkspaceSampleInput } from "../flow/workspace";
import { exportFcs, fcsExportFileName, type FlowFcsExportArgs, type FlowFcsExportSummary } from "../flow/fcs-export";
import { parseSpilloverCsv, type ApplyCompensationInput, type FlowCompensationState } from "../flow/compensation";
import { isFlowEnabled } from "../flow/feature-flag";
import { buildFlowSampleRef, importFcs, type FcsImportSummary } from "../flow/fcs";
import { createPopulation, validateGatingTree } from "../flow/gating";
import { isSampleNode, readFlowSample, type FlowCompensationRef, type FlowGatingRef, type FlowPopulationPredicate, type FlowPopulationRef, type FlowSampleRef, type FlowTransformRef } from "../flow/sample";
import { buildPopulationStatsTable, computePopulationStats, resolvePopulationIndices, type PopulationStats } from "../flow/stats";
import { createFlowStore, loadSample, type FlowEventStore } from "../flow/store";
import {
  FLOW_TRANSFORM_CONVENTION_CURRENT,
  applyFlowTransform,
  resolveTransform,
  type FlowTransformKind,
  type FlowTransformResult,
} from "../flow/transforms";
import { parseFlowWorkspace, resolveWspSamplePath } from "../flow/wsp-reader";
import type { TableData } from "../store/types";
import type { DocumentState } from "./mcp-document";
import { readText as nativeReadText, writeFile as nativeWriteFile } from "../native";

/** What the flow jobs need, injectable so a harness can drive them
 *  without a webview (defaults: the real store actions + Tauri commands). */
export interface FlowJobDeps {
  getState: () => DocumentState;
  /** The store's `createFlowSample` action (default: the real one). */
  createFlowSample?: (ref: FlowSampleRef) => string;
  /** The store's `updateFlowSampleCompensation` action (seq 447;
   *  default: the real one). */
  updateFlowSampleCompensation?: (sampleId: string, compensation: FlowCompensationRef) => void;
  /** The store's `createFlowStatsTable` action (seq 449; default: the real one). */
  createFlowStatsTable?: (table: TableData, name: string, sampleIds: readonly string[]) => string;
  /** The event store the stats job reads (seq 449; default: the live store). */
  flowStore?: FlowEventStore;
  /** The importer (default: the real `flow_import_fcs` Tauri command). */
  importFcs?: (path: string, sampleId?: string, name?: string, dataset?: number) => Promise<FcsImportSummary>;
  /** Apply a spillover matrix in the event store (seq 447; default: the
   *  real store — the Rust store in the app, in-memory in a harness). */
  applyCompensation?: (sampleId: string, input: ApplyCompensationInput) => Promise<FlowCompensationState>;
  /** The store's `updateFlowSampleTransforms` action (default: the real
   *  one) — records the transform on the sample node after it applies. */
  updateFlowSampleTransforms?: (sampleId: string, transform: FlowTransformRef) => void;
  /** The store's `updateFlowSampleGating` action (seq 450; default: the
   *  real one) — records the gating tree on the sample node after a gate
   *  is created / edited / deleted. */
  updateFlowSampleGating?: (sampleId: string, gating: FlowGatingRef) => void;
  /** The transform applier (default: the real `flow_apply_transform`
   *  Tauri command). */
  applyFlowTransform?: (
    sampleId: string,
    parameter: string,
    transform: FlowTransformRef,
  ) => Promise<FlowTransformResult>;
  /** The file IO the workspace export writes through (seq F3-wsp;
   *  default: the real `write_file` call). */
  exportIo?: {
    writeFile: (path: string, data: string | Uint8Array) => Promise<unknown>;
  };
  /** The FCS exporter (seq 635; default: the real `flow_export_fcs`
   *  Tauri command). */
  exportFcs?: (args: FlowFcsExportArgs) => Promise<FlowFcsExportSummary>;
  /** Read a text file (the `.wsp` workspace XML; default: the real
   *  `read_text` call). Injectable so a harness can drive the import. */
  readTextFile?: (path: string) => Promise<string>;
  /** Wait for the store to settle after a dispatch (see mcp-dispatch.ts). */
  flushUntilRevision?: (before: number) => Promise<void>;
  flush?: () => Promise<void>;
}

/** The `flow-population-stats` job's args, as Rust sends them (snake_case,
 *  nulls for absent `Option`s). */
export interface PopulationStatsJobArgs {
  sample_id?: unknown;
  populations?: unknown;
  name?: unknown;
}

/** The `import-fcs` job's args, as Rust sends them (snake_case, nulls for
 *  absent `Option`s). */
export interface ImportFcsJobArgs {
  path?: unknown;
  sample_id?: unknown;
  name?: unknown;
  dataset?: unknown;
}

function optString(value: unknown, name: string): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new Error(`Job argument “${name}” must be a string.`);
  return value;
}

function reqString(value: unknown, name: string): string {
  const found = optString(value, name);
  if (found === undefined || found === "") throw new Error(`Job argument “${name}” is required.`);
  return found;
}

function reqStringArray(value: unknown, name: string): string[] {
  if (!Array.isArray(value) || value.length === 0 || value.some((v) => typeof v !== "string" || v === "")) {
    throw new Error(`Job argument “${name}” must be a non-empty array of names.`);
  }
  return value as string[];
}

function reqNumberMatrix(value: unknown, name: string): number[][] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`Job argument “${name}” must be a non-empty array of rows.`);
  }
  return value.map((row, i) => {
    if (!Array.isArray(row) || row.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
      throw new Error(`Job argument “${name}” row ${i + 1} must hold only finite numbers.`);
    }
    return row as number[];
  });
}

/** Mirror one sample's readable columns into the synchronous viewer
 *  store (seq 450): the plot builders read the sync facade
 *  (`src/flow/store.ts`'s `loadSample` / `getColumn`), while imports,
 *  compensation and transforms land in the async store (the Rust store
 *  in the app, in-memory in a harness) — without the mirror the plots
 *  never draw in the import session. Best-effort: a mirror failure
 *  never fails the job it follows (the sample node + async store
 *  already hold the truth, and the viewer stays empty rather than
 *  breaking the import). A sample with no columns in the async store
 *  yet (a node-test harness) is skipped silently. */
async function mirrorSampleToViewer(deps: FlowJobDeps, ref: FlowSampleRef): Promise<void> {
  try {
    const store = deps.flowStore ?? createFlowStore();
    const paramNames = ref.parameters.map((p) => p.name);
    const columns: Float32Array[] = [];
    for (const param of paramNames) {
      const column = await store.getColumn(ref.sampleId, param);
      if (column === null) return;
      columns.push(column);
    }
    loadSample(ref.sampleId, columns, paramNames, { fileName: ref.name });
  } catch {
    // Mirror-only failure: the job's own result stands.
  }
}

/** Wait for a created sample node to be readable through `getState()`.
 *  The MCP dispatcher supplies `flushUntilRevision` (the v1.6 race fix);
 *  the UI import path (drag-drop / Open / Import FCS File) supplies only
 *  a zero-timer `flush`, and React can defer the create commit — and the
 *  layout effect that keeps `getState()` current — past that timer, so
 *  the read-back below saw pre-create state, threw, and the viewer
 *  mirror never ran: the sample sheet said "Events not loaded" and its
 *  graphs drew empty axes (Dec 18 gate). Poll the monotonic revision
 *  (or the node itself, for a harness whose revision never moves)
 *  instead of trusting the clock; bounded, so a create that truly never
 *  lands still falls through to the plain read-back error. */
async function settleAfterSampleCreate(
  deps: FlowJobDeps,
  beforeRevision: number,
  sampleNodeId: string,
): Promise<void> {
  if (deps.flushUntilRevision) {
    await deps.flushUntilRevision(beforeRevision);
    return;
  }
  await deps.flush?.();
  const deadline = Date.now() + 2000;
  for (;;) {
    const state = deps.getState();
    if (state.revision > beforeRevision || state.nodes[sampleNodeId]?.type === "sample") return;
    if (Date.now() >= deadline) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/** Import one FCS file as a sample node in this project. Returns the
 *  import summary (counts, parameter names, spillover presence,
 *  normalisations, warnings) — never event arrays. */
export async function executeImportFcs(
  deps: FlowJobDeps,
  args: ImportFcsJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before importing an FCS file.",
    );
  }
  const path = reqString(args.path, "path");
  if (!path.trim()) throw new Error('Job argument "path" must not be empty.');
  // TITER-607 (audit): default IDs are unique per import, and an ID already
  // in the project is refused instead of colliding.
  const requestedId = optString(args.sample_id, "sample_id");
  const sampleId = requestedId?.trim() ? requestedId : `fcs-${crypto.randomUUID()}`;
  const ensureAvailable = (id: string) => {
    if (Object.hasOwn(deps.getState().nodes, id)) {
      throw new Error(`A project node with ID “${id}” already exists. Choose a different sample ID.`);
    }
  };
  ensureAvailable(sampleId);
  const name = optString(args.name, "name");
  if (name !== undefined && !name.trim()) throw new Error("The sample name must not be empty.");
  const dataset = optNumber(args.dataset, "dataset");
  if (dataset !== undefined && (!Number.isInteger(dataset) || dataset < 0)) {
    throw new Error('Job argument "dataset" must be a non-negative integer (0-based $NEXTDATA index).');
  }
  const create =
    deps.createFlowSample ??
    (() => {
      throw new Error("This window can't create a flow sample (no createFlowSample).");
    });
  const importer = deps.importFcs ?? importFcs;
  const summary = await importer(path, sampleId, name, dataset);
  const ref = buildFlowSampleRef(summary);
  ensureAvailable(ref.sampleId);
  const beforeRevision = deps.getState().revision;
  const sampleNodeId = create(ref);
  await settleAfterSampleCreate(deps, beforeRevision, sampleNodeId);
  const after = deps.getState();
  const created = after.nodes[sampleNodeId];
  // The viewer reads the sync facade — mirror the imported columns into
  // it, so the sample's plots draw in this session (seq 450). Mirror
  // BEFORE the readback verdict: a lagging readback (the UI import
  // path's flush is one tick) must not strand the events unloaded
  // behind a "couldn't import" alert for a sample that did land
  // (FCS lane A).
  await mirrorSampleToViewer(deps, ref);
  if (!created || created.type !== "sample") {
    throw new Error(
      "Imported the FCS file but its sample node could not be read back — ask titer_list_projects for the new sample.",
    );
  }
  return {
    result: {
      project_id: projectId,
      sample_id: summary.sampleId,
      name: created.name,
      source_path: summary.sourcePath,
      version: summary.version,
      dataset: summary.dataset,
      event_count: summary.eventCount,
      parameters: summary.parameters.map((p) => p.name),
      datasets: summary.datasets,
      has_spillover: summary.spillover !== null && summary.spillover !== undefined,
      time_step: summary.timeStep ?? null,
      normalisations: summary.normalisations,
      warnings: summary.warnings,
    },
    created: { sample_id: sampleNodeId },
  };
}

/** Apply a sample reference's recorded compensation (when asked) and
 *  display transforms to its freshly imported store columns, in
 *  raw → compensate → transform order. Gate coordinates live in
 *  compensated + transformed space, so a `.wsp` import or a reload
 *  that skipped this would evaluate every gate on raw values.
 *  Failures warn by sample/parameter name and report what actually
 *  applied — never a silent partial. */
async function applyRecordedCompensationAndTransforms(
  deps: FlowJobDeps,
  ref: FlowSampleRef,
  applyCompensation: boolean,
  warnings: string[],
): Promise<{ compensationApplied: boolean; transformsApplied: number }> {
  let compensationApplied = false;
  if (applyCompensation && ref.compensation) {
    try {
      const apply =
        deps.applyCompensation ??
        ((id: string, input: ApplyCompensationInput) => createFlowStore().applyCompensation(id, input));
      const state = await apply(ref.sampleId, {
        fluorochromes: ref.compensation.fluorochromes,
        matrix: ref.compensation.spillover,
        source: ref.compensation.source,
      });
      compensationApplied = state.applied;
    } catch (e) {
      warnings.push(
        `Sample "${ref.name}": compensation could not be applied — ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  let transformsApplied = 0;
  for (const transform of ref.transforms ?? []) {
    try {
      const apply = deps.applyFlowTransform ?? applyFlowTransform;
      await apply(ref.sampleId, transform.parameter, transform);
      transformsApplied++;
    } catch (e) {
      warnings.push(
        `Sample "${ref.name}": transform on "${transform.parameter}" could not be applied — ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
  return { compensationApplied, transformsApplied };
}

/** The `import-flow-workspace` job's args. */
export interface ImportFlowWorkspaceJobArgs {
  path?: unknown;
}

/** Import one FlowJo `.wsp` workspace (FCS Lane C): parse the
 *  workspace, import each sample's FCS file (relative DataSet URIs
 *  resolve against the workspace folder), and overlay the workspace's
 *  gating tree, compensation and transforms on the imported sample —
 *  applying compensation + transforms to the store so the gates
 *  evaluate in the space they were drawn in. A sample whose FCS file
 *  cannot be imported still lands as a reference node carrying its
 *  gates (events not loaded), warned by name, so the workspace
 *  structure is never silently dropped; it can be reloaded later.
 *  This is the user entry the `.wsp` reader lacked: Open, drag-drop,
 *  Open With, Open Recent and File ▸ Import FlowJo Workspace all land
 *  here, and the module-off guard refuses before anything is read. */
export async function executeImportFlowWorkspace(
  deps: FlowJobDeps,
  args: ImportFlowWorkspaceJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before importing a FlowJo workspace.",
    );
  }
  const path = reqString(args.path, "path");
  if (!path.trim()) throw new Error('Job argument "path" must not be empty.');
  const create =
    deps.createFlowSample ??
    (() => {
      throw new Error("This window can't create a flow sample (no createFlowSample).");
    });
  const read = deps.readTextFile ?? nativeReadText;
  const parsed = parseFlowWorkspace(await read(path));
  if (!parsed.samples.length) {
    throw new Error(
      `“${path}” lists no samples${parsed.warnings.length ? ` (${parsed.warnings.join("; ")})` : ""} — nothing was imported.`,
    );
  }
  const warnings: string[] = [...parsed.warnings];
  const importer = deps.importFcs ?? importFcs;
  const samples: Record<string, unknown>[] = [];
  const createdIds: string[] = [];
  for (const { sample: wspRef } of parsed.samples) {
    let sampleId = `wsp-${crypto.randomUUID()}`;
    while (Object.hasOwn(deps.getState().nodes, sampleId)) sampleId = `wsp-${crypto.randomUUID()}`;
    const sourcePath = resolveWspSamplePath(path, wspRef.sourcePath);
    let ref: FlowSampleRef | null = null;
    let loaded = false;
    let compensationApplied = false;
    let transformsApplied = 0;
    if (!sourcePath) {
      warnings.push(`Sample "${wspRef.name}": the workspace names no FCS file — imported as a reference only, events not loaded.`);
    } else {
      try {
        const summary = await importer(sourcePath, sampleId, wspRef.name);
        const imported = buildFlowSampleRef(summary);
        ref = {
          ...imported,
          name: wspRef.name,
          ...(wspRef.gating ? { gating: wspRef.gating } : {}),
          ...(wspRef.transforms ? { transforms: wspRef.transforms } : {}),
          ...(wspRef.compensation
            ? { compensation: { ...wspRef.compensation, applied: false } }
            : imported.compensation
              ? { compensation: imported.compensation }
              : {}),
        };
        const fcsParams = new Set(summary.parameters.map((p) => p.name));
        const missing = (wspRef.parameters ?? []).map((p) => p.name).filter((name) => !fcsParams.has(name));
        if (missing.length) {
          warnings.push(
            `Sample "${wspRef.name}": the FCS file has no parameter(s) ${missing.join(", ")} the workspace gates on.`,
          );
        }
        if (wspRef.eventCount > 0 && wspRef.eventCount !== summary.eventCount) {
          warnings.push(
            `Sample "${wspRef.name}": the workspace recorded ${wspRef.eventCount} events but the FCS file holds ${summary.eventCount}.`,
          );
        }
        // Only the workspace's own matrix applies: its gates were drawn
        // against that compensation state. A matrix the FCS file merely
        // carries (no workspace matrix) stays unapplied, exactly like a
        // plain FCS import.
        const applied = await applyRecordedCompensationAndTransforms(
          deps,
          ref,
          wspRef.compensation !== undefined,
          warnings,
        );
        compensationApplied = applied.compensationApplied;
        transformsApplied = applied.transformsApplied;
        if (ref.compensation) ref = { ...ref, compensation: { ...ref.compensation, applied: compensationApplied } };
        loaded = true;
      } catch (e) {
        warnings.push(
          `Sample "${wspRef.name}": its FCS file "${sourcePath}" could not be imported (${e instanceof Error ? e.message : String(e)}) — imported as a reference only, events not loaded.`,
        );
      }
    }
    if (!ref) {
      ref = {
        ...wspRef,
        sampleId,
        sourcePath,
        ...(wspRef.compensation ? { compensation: { ...wspRef.compensation, applied: false } } : {}),
      };
    }
    const beforeRevision = deps.getState().revision;
    let nodeId: string;
    try {
      nodeId = create(ref);
    } catch (e) {
      // One sample's create failing must not strand the samples
      // already imported behind a whole-workspace failure with no
      // report (sweep 142): warn by name and carry on.
      warnings.push(
        `Sample "${ref.name}": its sample sheet could not be created (${e instanceof Error ? e.message : String(e)}) — skipped.`,
      );
      continue;
    }
    if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
    else await deps.flush?.();
    createdIds.push(nodeId);
    if (loaded) await mirrorSampleToViewer(deps, ref);
    samples.push({
      sample_id: nodeId,
      name: ref.name,
      source_path: ref.sourcePath,
      event_count: ref.eventCount,
      populations: ref.gating?.populations.length ?? 0,
      loaded,
      compensation_applied: compensationApplied,
      transforms_applied: transformsApplied,
    });
  }
  return {
    result: {
      project_id: projectId,
      path,
      version: parsed.version ?? null,
      flowjo_version: parsed.flowJoVersion ?? null,
      samples,
      warnings,
    },
    created: { sample_ids: createdIds },
  };
}

/** The `reload-flow-sample` job's args. */
export interface ReloadFlowSampleJobArgs {
  sample_id?: unknown;
}

/** Reload one saved sample's events into its own sampleId (FCS Lane
 *  C, save/reopen): a reopened project holds the sample reference,
 *  gates and graphs but no events, and re-importing the FCS file
 *  used to mint a second sample the gates/graphs do not point at.
 *  This imports the recorded source file under the saved id, then
 *  reapplies the recorded compensation (when it was applied) and
 *  transforms, so the existing gates and graphs draw live again. */
export async function executeReloadFlowSample(
  deps: FlowJobDeps,
  args: ReloadFlowSampleJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before reloading a flow sample.",
    );
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const node = deps.getState().nodes[sampleId];
  if (!node || node.type !== "sample" || !node.flowSample) {
    throw new Error(`No flow sample "${sampleId}" in this project — import it first (titer_import_fcs).`);
  }
  const ref = readFlowSample(node.flowSample);
  if (!ref) {
    throw new Error(`Sample "${sampleId}" in this project is not a readable flow sample.`);
  }
  if (!ref.sourcePath) {
    throw new Error(`Sample "${ref.name}" records no source file — there is nothing to reload from.`);
  }
  if (ref.sourceKind !== "fcs") {
    throw new Error(
      `Sample "${ref.name}" points at a ${ref.sourceKind} sidecar, which cannot be reloaded yet — re-import its FCS file.`,
    );
  }
  const importer = deps.importFcs ?? importFcs;
  const summary = await importer(ref.sourcePath, ref.sampleId, ref.name, ref.dataset);
  if (summary.sampleId !== ref.sampleId) {
    throw new Error(
      `Reloaded "${ref.sourcePath}" under sample id "${summary.sampleId}", not the saved "${ref.sampleId}" — the saved gates would not see it.`,
    );
  }
  const warnings: string[] = [...summary.warnings];
  const fcsParams = new Set(summary.parameters.map((p) => p.name));
  const missing = ref.parameters.map((p) => p.name).filter((name) => !fcsParams.has(name));
  if (missing.length) {
    warnings.push(`Sample "${ref.name}": the FCS file has no parameter(s) ${missing.join(", ")} the saved sample records.`);
  }
  if (summary.eventCount !== ref.eventCount) {
    warnings.push(
      `Sample "${ref.name}": the saved sample recorded ${ref.eventCount} events but the FCS file now holds ${summary.eventCount}.`,
    );
  }
  const applied = await applyRecordedCompensationAndTransforms(
    deps,
    ref,
    ref.compensation?.applied === true,
    warnings,
  );
  await mirrorSampleToViewer(deps, ref);
  return {
    result: {
      project_id: projectId,
      sample_id: ref.sampleId,
      name: ref.name,
      source_path: ref.sourcePath,
      event_count: summary.eventCount,
      populations: ref.gating?.populations.length ?? 0,
      compensation_applied: applied.compensationApplied,
      transforms_applied: applied.transformsApplied,
      warnings,
    },
  };
}

/** The `apply-flow-compensation` job's args, as Rust sends them
 *  (snake_case, nulls for absent `Option`s). */
export interface ApplyFlowCompensationJobArgs {
  sample_id?: unknown;
  source?: unknown;
  fluorochromes?: unknown;
  matrix?: unknown;
  matrix_csv?: unknown;
}

/** Apply a spillover matrix to one sample's stored events (seq 447).
 *  The matrix comes from the sample's own file record (`source:
 *  "file"`, the default), a FlowJo-style CSV/TSV matrix text (`source:
 *  "csv"`, `matrix_csv`), or an explicit fluorochrome list + matrix
 *  (`source: "manual"`). The store apply recomputes from RAW, so
 *  re-applying with an edited matrix never double-compensates; the
 *  sample node records the applied matrix + `applied: true`. Returns a
 *  summary only — never event arrays. */
export async function executeApplyFlowCompensation(
  deps: FlowJobDeps,
  args: ApplyFlowCompensationJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before applying compensation.",
    );
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const source = optString(args.source, "source") ?? "file";
  if (source !== "file" && source !== "csv" && source !== "manual") {
    throw new Error(`Job argument “source” must be "file", "csv" or "manual".`);
  }
  // Resolve the matrix, by source.
  let fluorochromes: string[];
  let matrix: number[][];
  if (source === "file") {
    const node = deps.getState().nodes[sampleId];
    const ref = node?.type === "sample" ? node.flowSample : undefined;
    const comp = ref?.compensation;
    if (!comp) {
      throw new Error(
        `Sample “${sampleId}” has no spillover matrix — import an FCS file that carries $SPILLOVER, or pass a matrix explicitly (source "csv" or "manual").`,
      );
    }
    fluorochromes = comp.fluorochromes;
    matrix = comp.spillover;
  } else if (source === "csv") {
    const parsed = parseSpilloverCsv(reqString(args.matrix_csv, "matrix_csv"));
    fluorochromes = parsed.fluorochromes;
    matrix = parsed.matrix;
  } else {
    fluorochromes = reqStringArray(args.fluorochromes, "fluorochromes");
    matrix = reqNumberMatrix(args.matrix, "matrix");
  }
  const apply =
    deps.applyCompensation ??
    ((id: string, input: ApplyCompensationInput) => createFlowStore().applyCompensation(id, input));
  const state = await apply(sampleId, { fluorochromes, matrix, source });
  // Record the applied matrix on the sample node — the project's record
  // of what the stored events now are.
  const update =
    deps.updateFlowSampleCompensation ??
    (() => {
      throw new Error("This window can't update a flow sample (no updateFlowSampleCompensation).");
    });
  const beforeRevision = deps.getState().revision;
  update(sampleId, {
    fluorochromes: [...state.fluorochromes],
    spillover: state.spillover,
    source,
    applied: true,
  });
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
  const after = deps.getState();
  const node = after.nodes[sampleId];
  if (!node || node.type !== "sample" || node.flowSample?.compensation?.applied !== true) {
    throw new Error(
      "Applied compensation but the sample node could not be read back — ask titer_list_projects for the sample.",
    );
  }
  // The viewer reads the sync facade — re-mirror the compensated columns
  // into it, so the plots show the compensated values (seq 450).
  await mirrorSampleToViewer(deps, node.flowSample);
  return {
    result: {
      project_id: projectId,
      sample_id: sampleId,
      fluorochromes: state.fluorochromes,
      source,
      applied: true,
      event_count: node.flowSample.eventCount,
      parameters_compensated: state.fluorochromes.length,
    },
  };
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function reqNumber(value: unknown, name: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Job argument "${name}" must be a finite number.`);
  }
  return value;
}

function optNumber(value: unknown, name: string): number | undefined {
  if (value === undefined || value === null) return undefined;
  return reqNumber(value, name);
}

/** One population's predicate, parsed strictly (seq 450, F3): every
 *  kind the forgiving file reader accepts, with the same bounds rules —
 *  a job that names a bad gate is refused, not silently reinterpreted. */
function readJobPredicate(raw: unknown, what: string): FlowPopulationPredicate {
  if (!isObj(raw)) throw new Error(`Job argument "${what}" must be an object.`);
  switch (raw.kind) {
    case "range": {
      const param = reqString(raw.param, `${what}.param`);
      const min = optNumber(raw.min, `${what}.min`);
      const max = optNumber(raw.max, `${what}.max`);
      if (min !== undefined && max !== undefined && min > max) {
        throw new Error(`Job argument "${what}.min" must not exceed "${what}.max".`);
      }
      return { kind: "range", param, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
    }
    case "rect": {
      const xParam = reqString(raw.xParam, `${what}.xParam`);
      const yParam = reqString(raw.yParam, `${what}.yParam`);
      const xMin = reqNumber(raw.xMin, `${what}.xMin`);
      const xMax = reqNumber(raw.xMax, `${what}.xMax`);
      const yMin = reqNumber(raw.yMin, `${what}.yMin`);
      const yMax = reqNumber(raw.yMax, `${what}.yMax`);
      if (xMin > xMax || yMin > yMax) throw new Error(`Job argument "${what}" has an inverted range.`);
      return { kind: "rect", xParam, yParam, xMin, xMax, yMin, yMax };
    }
    case "polygon": {
      const xParam = reqString(raw.xParam, `${what}.xParam`);
      const yParam = reqString(raw.yParam, `${what}.yParam`);
      if (!Array.isArray(raw.vertices) || raw.vertices.length < 3) {
        throw new Error(`Job argument "${what}.vertices" needs at least 3 vertices.`);
      }
      const vertices: [number, number][] = (raw.vertices as unknown[]).map((v, i) => {
        if (!Array.isArray(v) || v.length !== 2) throw new Error(`Job argument "${what}.vertices[${i}]" must be [x, y].`);
        return [reqNumber(v[0], `${what}.vertices[${i}][0]`), reqNumber(v[1], `${what}.vertices[${i}][1]`)] as [number, number];
      });
      return { kind: "polygon", xParam, yParam, vertices };
    }
    case "ellipse": {
      const xParam = reqString(raw.xParam, `${what}.xParam`);
      const yParam = reqString(raw.yParam, `${what}.yParam`);
      const cx = reqNumber(raw.cx, `${what}.cx`);
      const cy = reqNumber(raw.cy, `${what}.cy`);
      const rx = reqNumber(raw.rx, `${what}.rx`);
      const ry = reqNumber(raw.ry, `${what}.ry`);
      if (rx <= 0 || ry <= 0) throw new Error(`Job argument "${what}" needs positive radii.`);
      const rotation = optNumber(raw.rotation, `${what}.rotation`);
      return { kind: "ellipse", xParam, yParam, cx, cy, rx, ry, ...(rotation !== undefined ? { rotation } : {}) };
    }
    case "quadrant": {
      const xParam = reqString(raw.xParam, `${what}.xParam`);
      const yParam = reqString(raw.yParam, `${what}.yParam`);
      const xThreshold = reqNumber(raw.xThreshold, `${what}.xThreshold`);
      const yThreshold = reqNumber(raw.yThreshold, `${what}.yThreshold`);
      const quadrant = raw.quadrant;
      if (quadrant !== "Q1" && quadrant !== "Q2" && quadrant !== "Q3" && quadrant !== "Q4") {
        throw new Error(`Job argument "${what}.quadrant" must be Q1, Q2, Q3 or Q4.`);
      }
      return { kind: "quadrant", xParam, yParam, xThreshold, yThreshold, quadrant };
    }
    case "boolean": {
      const op = raw.op;
      if (op !== "and" && op !== "or" && op !== "not") {
        throw new Error(`Job argument "${what}.op" must be "and", "or" or "not".`);
      }
      const populationIds = reqStringArray(raw.populationIds, `${what}.populationIds`);
      if (op === "not" && populationIds.length !== 1) {
        throw new Error(`Job argument "${what}" uses NOT over ${populationIds.length} populations — NOT takes exactly one.`);
      }
      if (op !== "not" && populationIds.length < 2) {
        throw new Error(`Job argument "${what}" uses ${op} over ${populationIds.length} populations — AND / OR need at least two.`);
      }
      return { kind: "boolean", op, populationIds };
    }
    default:
      throw new Error(`Job argument "${what}.kind" must be "range", "rect", "polygon", "ellipse", "quadrant" or "boolean".`);
  }
}

/** An ad-hoc populations tree, parsed strictly: every population needs an
 *  id and a name, parent ids must be strings, ids must be unique. */
function parsePopulations(raw: unknown): FlowPopulationRef[] {
  if (!Array.isArray(raw)) throw new Error('Job argument "populations" must be an array of populations.');
  if (raw.length === 0) throw new Error('Job argument "populations" must name at least one population.');
  const pops: FlowPopulationRef[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!isObj(entry)) throw new Error(`Job argument "populations[${i}]" must be an object.`);
    const id = reqString(entry.id, `populations[${i}].id`);
    const name = reqString(entry.name, `populations[${i}].name`);
    if (seen.has(id)) throw new Error(`Job argument "populations[${i}].id" duplicates "${id}".`);
    seen.add(id);
    const parentId =
      entry.parent_id === undefined || entry.parent_id === null
        ? null
        : reqString(entry.parent_id, `populations[${i}].parent_id`);
    const population: FlowPopulationRef = { id, name, parentId };
    if (entry.predicate !== undefined && entry.predicate !== null) {
      population.predicate = readJobPredicate(entry.predicate, `populations[${i}].predicate`);
    }
    pops.push(population);
  }
  return pops;
}

/** Per-population statistics for one sample, as an ordinary table node.
 *  Counts, frequencies, medians/MFIs, geo-mean, CV, robust CV/SD and
 *  percentiles per gated population, per parameter — computed in pure TS
 *  over the event store (`src/flow/stats.ts`), never event arrays. With no
 *  ad-hoc `populations`, the sample node's own gating tree is used; a
 *  sample with no gates reads as the root population alone. */
/** Load one column flavour for every parameter. Gates evaluate on
 *  readable columns (compensated + display-transformed); population
 *  fluorescence statistics are computed on base columns (compensated,
 *  never transformed) — FlowJo median/MFI are linear-scale values, and
 *  the real-data lane found logicle-scale medians (0.46) reported where
 *  FlowJo reports 1754.3. */
async function loadColumns(
  store: FlowEventStore,
  sampleId: string,
  paramNames: readonly string[],
  flavour: "readable" | "base",
): Promise<Float32Array[] | null> {
  const columns: Float32Array[] = [];
  for (const param of paramNames) {
    const column = flavour === "base" ? await store.getBaseColumn(sampleId, param) : await store.getColumn(sampleId, param);
    if (column === null) return null;
    columns.push(column);
  }
  return columns;
}

export async function executePopulationStats(
  deps: FlowJobDeps,
  args: PopulationStatsJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error("The FlowJo module is off — turn it on in Settings before computing population statistics.");
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const name = optString(args.name, "name");
  if (name !== undefined && !name.trim()) throw new Error("The stats table name must not be empty.");
  const state = deps.getState();
  const node = state.nodes[sampleId];
  if (!node || !isSampleNode(node)) {
    throw new Error(`No flow sample "${sampleId}" in this project — import it first (titer_import_fcs).`);
  }
  const ref = node.flowSample;
  // The sample's own gating tree is trusted as filed (the forgiving reader
  // already dropped bad predicates); an ad-hoc tree is parsed strictly.
  const populations =
    args.populations !== undefined && args.populations !== null
      ? parsePopulations(args.populations)
      : (ref.gating?.populations ?? [{ id: "root", name: "All events", parentId: null }]);
  const store = deps.flowStore ?? createFlowStore();
  const paramNames = ref.parameters.map((p) => p.name);
  const columns = await loadColumns(store, sampleId, paramNames, "readable");
  if (columns === null) {
    throw new Error(`Sample "${sampleId}" has no readable columns in the event store — re-import it.`);
  }
  const baseColumns = await loadColumns(store, sampleId, paramNames, "base");
  if (baseColumns === null) {
    throw new Error(`Sample "${sampleId}" has no base columns in the event store — re-import it.`);
  }
  const indices = resolvePopulationIndices(columns, paramNames, populations);
  const stats = computePopulationStats(baseColumns, paramNames, populations, indices);
  const table = buildPopulationStatsTable(stats, paramNames);
  const tableName = name ?? `${ref.name} population stats`;
  const create =
    deps.createFlowStatsTable ??
    (() => {
      throw new Error("This window can't create a flow stats table (no createFlowStatsTable).");
    });
  const beforeRevision = state.revision;
  const tableId = create(table, tableName, [sampleId]);
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
  const after = deps.getState();
  const createdNode = after.nodes[tableId];
  if (!createdNode || createdNode.type !== "table") {
    throw new Error(
      "Computed the population stats but their table node could not be read back — ask titer_list_projects for the new table.",
    );
  }
  return {
    result: {
      project_id: projectId,
      sample_id: sampleId,
      table_id: tableId,
      name: createdNode.name,
      populations: stats.map((s) => ({
        id: s.id,
        name: s.name,
        count: s.count,
        pct_parent: s.pctParent,
        pct_grandparent: s.pctGrandparent,
        pct_total: s.pctTotal,
      })),
      rows: table.rows.length,
    },
    created: { table_id: tableId },
  };
}

/** The `transform-flow-parameter` job's args, as Rust sends them
 *  (snake_case, nulls for absent `Option`s). */
export interface TransformFlowParameterJobArgs {
  sample_id?: unknown;
  parameter?: unknown;
  kind?: unknown;
  params?: unknown;
}

/** Apply one display transform to one parameter of a loaded sample (seq
 *  448, F2b): the store transforms the base column (compensated when
 *  active, else raw) into a display-layer copy — raw is never mutated
 *  (#117) — and the sample node records it, so the `.hlx` file knows
 *  what was applied. A parameter that already carries a transform is
 *  refused — reload the sample to start from raw values. Returns
 *  the before/after stats of the parameter — never event arrays. */
export async function executeTransformFlowParameter(
  deps: FlowJobDeps,
  args: TransformFlowParameterJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before transforming a flow parameter.",
    );
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const parameter = reqString(args.parameter, "parameter");
  const kind = reqString(args.kind, "kind");
  const rawParams: Record<string, number> = {};
  if (args.params !== undefined && args.params !== null) {
    if (typeof args.params !== "object" || Array.isArray(args.params)) {
      throw new Error("Job argument “params” must be an object of numbers.");
    }
    for (const [k, v] of Object.entries(args.params as Record<string, unknown>)) {
      if (typeof v !== "number" || !Number.isFinite(v)) {
        throw new Error(`Transform parameter “${k}” must be a finite number.`);
      }
      rawParams[k] = v;
    }
  }
  // Resolve + validate first (unknown kind / out-of-range W, A, T …):
  // nothing is applied when the parameters are wrong.
  const resolved = resolveTransform(kind as FlowTransformKind, rawParams);
  const ref: FlowTransformRef = {
    parameter,
    kind: resolved.kind,
    params: {
      T: resolved.T,
      W: resolved.W,
      M: resolved.M,
      A: resolved.A,
      base: resolved.base,
      floor: resolved.floor,
      // A transform applied now is current-convention; stamp it so the
      // persisted ref never reads back as legacy.
      convention: resolved.convention ?? FLOW_TRANSFORM_CONVENTION_CURRENT,
    },
  };
  const node = deps.getState().nodes[sampleId];
  if (!node || node.type !== "sample" || !node.flowSample) {
    throw new Error(`No flow sample “${sampleId}” in this project — import it first (titer_import_fcs).`);
  }
  const sample = readFlowSample(node.flowSample);
  if (!sample) {
    throw new Error(`Sample “${sampleId}” in this project is not a readable flow sample.`);
  }
  if (!sample.parameters.some((p) => p.name === parameter)) {
    throw new Error(`Sample “${sampleId}” has no parameter “${parameter}”.`);
  }
  const existing = sample.transforms?.find((t) => t.parameter === parameter);
  if (existing) {
    throw new Error(
      `Parameter “${parameter}” of sample “${sampleId}” already has a ${existing.kind} transform — reload the sample to start from raw values.`,
    );
  }
  const apply = deps.applyFlowTransform ?? applyFlowTransform;
  const result = await apply(sampleId, parameter, ref);
  const record =
    deps.updateFlowSampleTransforms ??
    (() => {
      throw new Error("This window can't record a flow transform (no updateFlowSampleTransforms).");
    });
  const beforeRevision = deps.getState().revision;
  record(sampleId, ref);
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
  // The viewer reads the sync facade — re-mirror the transformed column
  // into it, so the plots show the transformed values (seq 450).
  await mirrorSampleToViewer(deps, sample);
  return {
    result: {
      project_id: projectId,
      sample_id: sampleId,
      parameter,
      kind: resolved.kind,
      params: ref.params,
      event_count: result.eventCount,
      before: result.before,
      after: result.after,
    },
  };
}

/** The `create-flow-gate` job's args, as Rust sends them (snake_case,
 *  nulls for absent `Option`s). */
export interface CreateFlowGateJobArgs {
  sample_id?: unknown;
  population?: unknown;
}

/** The `list-flow-gates` / `apply-flow-gates` jobs' args. */
export interface ListFlowGatesJobArgs {
  sample_id?: unknown;
}

/** Parse one population from a job's args, strictly: every population
 *  needs an id and a name, parent ids must be strings, and the predicate
 *  (when present) is parsed by `readJobPredicate`. */
function parseJobPopulation(raw: unknown, what: string): FlowPopulationRef {
  if (!isObj(raw)) throw new Error(`Job argument "${what}" must be an object.`);
  const id = reqString(raw.id, `${what}.id`);
  const name = reqString(raw.name, `${what}.name`);
  const parentId =
    raw.parent_id === undefined || raw.parent_id === null
      ? null
      : reqString(raw.parent_id, `${what}.parent_id`);
  const population: FlowPopulationRef = { id, name, parentId };
  if (raw.predicate !== undefined && raw.predicate !== null) {
    population.predicate = readJobPredicate(raw.predicate, `${what}.predicate`);
  }
  return population;
}

/** Read a sample node's gating tree (or the root alone when it has
 *  none), refusing a missing / unreadable sample. */
function sampleGatingTree(deps: FlowJobDeps, sampleId: string): { node: { flowSample: FlowSampleRef }; populations: FlowPopulationRef[] } {
  const state = deps.getState();
  const node = state.nodes[sampleId];
  if (!node || !isSampleNode(node)) {
    throw new Error(`No flow sample "${sampleId}" in this project — import it first (titer_import_fcs).`);
  }
  const ref = node.flowSample;
  return { node: node as { flowSample: FlowSampleRef }, populations: ref.gating?.populations ?? [{ id: "root", name: "All events", parentId: null }] };
}

/** Create one gate (population) on a sample's gating tree (seq 450, F3):
 *  the population is validated against the existing tree (duplicate id,
 *  unknown parent, unknown boolean reference all refuse) and the new
 *  tree is recorded on the sample node. Returns the population id plus
 *  the tree size — never event arrays. */
export async function executeCreateFlowGate(
  deps: FlowJobDeps,
  args: CreateFlowGateJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error("The FlowJo module is off — turn it on in Settings before creating a flow gate.");
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const population = parseJobPopulation(args.population, "population");
  const { populations } = sampleGatingTree(deps, sampleId);
  const next = createPopulation(populations, population);
  validateGatingTree(next);
  const update =
    deps.updateFlowSampleGating ??
    (() => {
      throw new Error("This window can't update a flow sample's gating tree (no updateFlowSampleGating).");
    });
  const beforeRevision = deps.getState().revision;
  update(sampleId, { populations: next });
  if (deps.flushUntilRevision) await deps.flushUntilRevision(beforeRevision);
  else await deps.flush?.();
  const after = deps.getState();
  const node = after.nodes[sampleId];
  if (!node || node.type !== "sample" || !node.flowSample?.gating?.populations.some((p) => p.id === population.id)) {
    throw new Error("Created the gate but the sample node could not be read back — ask titer_list_projects for the sample.");
  }
  return {
    result: { project_id: projectId, sample_id: sampleId, population_id: population.id, name: population.name, populations: next.length },
    created: { population_id: population.id },
  };
}

/** List a sample's gating tree (seq 450, F3): every population with its
 *  parent and predicate, in tree order — never event arrays. */
export async function executeListFlowGates(
  deps: FlowJobDeps,
  args: ListFlowGatesJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error("The FlowJo module is off — turn it on in Settings before listing flow gates.");
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const { populations } = sampleGatingTree(deps, sampleId);
  return {
    result: {
      project_id: projectId,
      sample_id: sampleId,
      populations: populations.map((p) => ({ id: p.id, name: p.name, parent_id: p.parentId, predicate: p.predicate ?? null })),
    },
  };
}

/** Apply a sample's gating tree (seq 450, F3): evaluate every population
 *  over the event store's readable columns (compensated + transformed —
 *  the same values the plot shows) and return per-population counts and
 *  frequencies. Summaries only — never event arrays. */
export async function executeApplyFlowGates(
  deps: FlowJobDeps,
  args: ListFlowGatesJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error("The FlowJo module is off — turn it on in Settings before applying flow gates.");
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const { node, populations } = sampleGatingTree(deps, sampleId);
  const ref = node.flowSample;
  const store = deps.flowStore ?? createFlowStore();
  const paramNames = ref.parameters.map((p) => p.name);
  const columns = await loadColumns(store, sampleId, paramNames, "readable");
  if (columns === null) {
    throw new Error(`Sample "${sampleId}" has no readable columns in the event store — re-import it.`);
  }
  const baseColumns = await loadColumns(store, sampleId, paramNames, "base");
  if (baseColumns === null) {
    throw new Error(`Sample "${sampleId}" has no base columns in the event store — re-import it.`);
  }
  const indices = resolvePopulationIndices(columns, paramNames, populations);
  const stats = computePopulationStats(baseColumns, paramNames, populations, indices);
  return {
    result: {
      project_id: projectId,
      sample_id: sampleId,
      populations: stats.map((s) => ({
        id: s.id,
        name: s.name,
        count: s.count,
        pct_parent: s.pctParent,
        pct_grandparent: s.pctGrandparent,
        pct_total: s.pctTotal,
      })),
    },
  };
}

/** The `export-flow-workspace` job's args, as Rust sends them
 *  (snake_case, nulls for absent `Option`s). */
export interface ExportFlowWorkspaceJobArgs {
  sample_ids?: unknown;
  path?: unknown;
  group_name?: unknown;
}

/** Export flow samples as a FlowJo v10 `.wsp` workspace (F3-wsp): one
 *  group ("All Samples" unless `group_name` says otherwise), the gating
 *  tree of every named sample (all sample nodes when `sample_ids` is
 *  omitted), compensation + transforms references, and per-population
 *  statistics when they can be computed. Stats are computed here, in
 *  pure TS over the event store, exactly as the population-stats job
 *  computes them — so a sample whose tree holds any non-range gate, or
 *  whose columns are not loaded, exports without statistics and says so
 *  in `warnings` instead of failing the whole export. The file is
 *  written through the injected IO (default: the real `write_file`
 *  call); the result is a summary — never event arrays, never the XML. */
export async function executeExportFlowWorkspace(
  deps: FlowJobDeps,
  args: ExportFlowWorkspaceJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before exporting a FlowJo workspace.",
    );
  }
  const path = reqString(args.path, "path");
  if (!path.trim()) throw new Error('Job argument "path" must not be empty.');
  const groupName = optString(args.group_name, "group_name");
  if (groupName !== undefined && !groupName.trim()) {
    throw new Error("The workspace group name must not be empty.");
  }
  const state = deps.getState();
  let sampleIds: string[];
  if (args.sample_ids !== undefined && args.sample_ids !== null) {
    sampleIds = reqStringArray(args.sample_ids, "sample_ids");
  } else {
    sampleIds = state.rootOrder.filter((id) => state.nodes[id]?.type === "sample");
    if (!sampleIds.length) {
      throw new Error("This project has no flow samples — import one first (titer_import_fcs).");
    }
  }
  const inputs: WorkspaceSampleInput[] = [];
  const warnings: string[] = [];
  const store = deps.flowStore ?? createFlowStore();
  for (const sampleId of sampleIds) {
    const node = state.nodes[sampleId];
    if (!node || !isSampleNode(node)) {
      throw new Error(`No flow sample "${sampleId}" in this project — import it first (titer_import_fcs).`);
    }
    const ref = readFlowSample(node.flowSample);
    if (!ref) {
      throw new Error(`Sample "${sampleId}" in this project is not a readable flow sample.`);
    }
    let stats: PopulationStats[] | undefined;
    const pops = ref.gating?.populations ?? [{ id: "root", name: "All events", parentId: null }];
    const paramNames = ref.parameters.map((p) => p.name);
    try {
      const columns = await loadColumns(store, sampleId, paramNames, "readable");
      const baseColumns = columns === null ? null : await loadColumns(store, sampleId, paramNames, "base");
      if (columns === null || baseColumns === null) {
        warnings.push(
          `Sample "${ref.sampleId}" ("${ref.name}"): statistics omitted — the event store has no loaded columns for this sample (re-import it to include statistics).`,
        );
      } else {
        const indices = resolvePopulationIndices(columns, paramNames, pops);
        stats = computePopulationStats(baseColumns, paramNames, pops, indices);
      }
    } catch (e) {
      // A tree the range-only stats engine cannot evaluate (geometry
      // gates, until the gating lane's evaluator lands) skips statistics,
      // never fails the export — the gates themselves still serialize.
      warnings.push(
        `Sample "${ref.sampleId}" ("${ref.name}"): statistics omitted — ${e instanceof Error ? e.message : String(e)}`,
      );
    }
    inputs.push({ sample: ref, stats });
  }
  const built = buildFlowWorkspace({ samples: inputs, ...(groupName ? { groupName } : {}) });
  const write = deps.exportIo?.writeFile ?? nativeWriteFile;
  await write(path, built.xml);
  return {
    result: {
      project_id: projectId,
      path,
      group_name: groupName ?? "All Samples",
      samples: inputs.map((input) => ({
        sample_id: input.sample.sampleId,
        name: input.sample.name,
        populations: (input.sample.gating?.populations ?? []).length,
        stats_included: input.stats !== undefined,
      })),
      warnings: [...warnings, ...built.warnings],
      bytes: built.xml.length,
    },
  };
}

/** The `export-flow-fcs` job's args, as Rust sends them
 *  (snake_case, nulls for absent `Option`s). */
export interface ExportFlowFcsJobArgs {
  sample_id?: unknown;
  population_id?: unknown;
  path?: unknown;
}

/** Export one gated population (or the whole sample) as a new FCS 3.1
 *  file (seq 635): the Rust writer writes the store's BASE columns
 *  (compensated when applied, else raw — never display-transformed
 *  values) for the population's events, with the source spillover
 *  preserved as $SPILLOVER. The result is a summary — never event
 *  arrays. The executor resolves the sample + population from the
 *  project and hands the exporter the gating tree, the parameters
 *  (file order, with ranges and stains for $PnR / $PnS) and the
 *  node's recorded spillover; the store supplies the events. */
export async function executeExportFlowFcs(
  deps: FlowJobDeps,
  args: ExportFlowFcsJobArgs,
  projectId: string,
): Promise<{ result: unknown; created?: Record<string, unknown> }> {
  if (!isFlowEnabled()) {
    throw new Error(
      "The FlowJo module is off — turn it on in Settings before exporting a flow sample as FCS.",
    );
  }
  const sampleId = reqString(args.sample_id, "sample_id");
  const path = reqString(args.path, "path");
  if (!path.trim()) throw new Error('Job argument "path" must not be empty.');
  const populationId = optString(args.population_id, "population_id");
  if (populationId !== undefined && !populationId.trim()) {
    throw new Error("The population id must not be empty.");
  }
  const state = deps.getState();
  const node = state.nodes[sampleId];
  if (!node || !isSampleNode(node)) {
    throw new Error(`No flow sample "${sampleId}" in this project — import it first (titer_import_fcs).`);
  }
  const ref = readFlowSample(node.flowSample);
  if (!ref) {
    throw new Error(`Sample "${sampleId}" in this project is not a readable flow sample.`);
  }
  const populations = ref.gating?.populations ?? [];
  const population = populationId ? populations.find((p) => p.id === populationId) : undefined;
  if (populationId && !population) {
    throw new Error(
      `Sample "${ref.sampleId}" has no population "${populationId}" (unknown population) — list the sample's gates first (titer_list_flow_gates).`,
    );
  }
  const run = deps.exportFcs ?? exportFcs;
  const out = await run({
    sampleId: ref.sampleId,
    populationId: populationId ?? null,
    populations,
    path,
    name: fcsExportFileName(ref.name, population?.name ?? null),
    parameters: ref.parameters,
    sourceFluorochromes: ref.compensation?.fluorochromes ?? null,
    sourceSpillover: ref.compensation?.spillover ?? null,
    timeStep: ref.timeStep ?? null,
  });
  return {
    result: {
      project_id: projectId,
      sample_id: out.sampleId,
      population_id: out.populationId,
      population_name: out.populationName,
      event_count: out.eventCount,
      total_events: out.totalEvents,
      parameters: out.parameters,
      spillover: out.spillover,
      time_step: out.timeStep ?? null,
      path: out.path,
      bytes: out.bytes,
    },
  };
}
