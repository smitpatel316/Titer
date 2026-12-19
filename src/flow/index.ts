// FlowJo track, seq 441 (F1a): the flow module's public surface.
export type {
  FlowCompensationRef,
  FlowGatingRef,
  FlowParameterMeta,
  FlowPopulationPredicate,
  FlowPopulationRef,
  FlowSampleRef,
  FlowTransformRef,
} from "./sample";
export { createSampleNode, isSampleNode, readFlowSample } from "./sample";
export type {
  FlowEventStore,
  FlowLoadMeta,
  FlowParamStats,
  FlowSampleInfo,
  FlowSampleStats,
  FlowStoreStatus,
} from "./store";
export {
  FLOW_STORE_DEFAULT_BUDGET_BYTES,
  InMemoryFlowStore,
  TauriFlowStore,
  createFlowStore,
  isFlowEnabled,
  parameterNamesOf,
  setFlowEnabled,
} from "./store";
export {
  buildExperimentSummaryTable,
  buildSampleSummaryTable,
  createSummaryTableNode,
  formatFlowValue,
} from "./summary";
// FlowJo track, seq 450 (F3): the gating engine + Gating-ML 2.0.
export type { FlowGateEvaluation, GatingMlCompensation, GatingMlImport } from "./gating";
export {
  createPopulation,
  deletePopulation,
  evaluateGatesInRust,
  evaluatePredicate,
  exportGatingMl,
  importGatingMl,
  renamePopulation,
  reparentPopulation,
  setPopulationPredicate,
  validateGatingTree,
} from "./gating";
export { pointInPolygon } from "./stats";
export type {
  FcsImportDataset,
  FcsImportParameter,
  FcsImportSpillover,
  FcsImportSummary,
} from "./fcs";
export { buildFlowSampleRef, importFcs } from "./fcs";
// FlowJo track, seq 448 (F2b): the display transforms.
export type {
  FlowTransformKind,
  FlowTransformParams,
  FlowTransformResult,
  ResolvedFlowTransform,
} from "./transforms";
export {
  FLOW_TRANSFORM_CONVENTION_CURRENT,
  FLOW_TRANSFORM_CONVENTION_LEGACY,
  FLOW_TRANSFORM_DEFAULTS,
  applyFlowTransform,
  applyTransformToColumn,
  applyTransformValue,
  flowAxisTicks,
  formatFlowTick,
  invertTransformValue,
  resolveTransform,
  stampCurrentTransformConvention,
  transformFromRef,
} from "./transforms";
// FlowJo track, F3 (wsp): the FlowJo v10 .wsp workspace writer.
export type {
  BuildFlowWorkspaceOptions,
  BuildFlowWorkspaceResult,
  WorkspaceSampleInput,
} from "./workspace";
export {
  FLOW_WORKSPACE_FLOWJO_VERSION,
  FLOW_WORKSPACE_GROUP_NAME,
  FLOW_WORKSPACE_VERSION,
  buildFlowWorkspace,
} from "./workspace";
// FlowJo track, seq 635 (2.0.15): the FCS 3.1 export writer.
export type { FlowFcsExportArgs, FlowFcsExportSummary } from "./fcs-export";
export { exportFcs, fcsExportFileName } from "./fcs-export";
// FlowJo track, seq 707: the .wsp workspace reader.
export type { ParseFlowWorkspaceResult, ParsedWorkspaceSample } from "./wsp-reader";
export { parseFlowWorkspace, resolveWspSamplePath } from "./wsp-reader";
// FlowJo track, seq 708: compensation from single-stain controls.
export type { CompensationControl, SpilloverMatrix } from "./compensation";
export { estimateSpilloverFromControls } from "./compensation";
