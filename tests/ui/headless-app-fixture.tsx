// Headless E2E fixture: the real app shell on the mocked Tauri bridge
// (docs/headless-e2e.md). This is the "mock version of the app" the
// one-command suite drives — same React tree as src/main.tsx mounts,
// with every native call answered deterministically by
// tauri-internals-mock.ts. No Mac, no GUI session, no disposable HOME.
//
// Specs drive it two ways: real DOM (locators, keyboard) for user
// flows, and `window.__TITER_E2E_APP__` for bridge-level scenarios
// (dialog gate spans, telemetry flush with a fake POST, project-file
// round-trips through the mock FS) where the DOM has no handle.
// Adding a case: copy a headless-*.spec.ts, expose one more handle
// here if needed — never a shared checks file.
import { tauriMock } from "./tauri-internals-mock";
import { StrictMode, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
import { createDocumentImportActions } from "../../src/store/document-import";
import { useRef } from "react";
import { LayoutProvider } from "../../src/store/use-layout";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { AppShell } from "../../src/components/app-shell";
import * as native from "../../src/native";
import { DialogGate, SharedProcessGate, dialogGate } from "../../src/lib/dialog-gate";
import { serializeProjectFile, parseProjectText } from "../../src/lib/project-file";
import { convertPrism } from "../../src/lib/prism";
import { writePrism } from "../../src/lib/prism-write";
import { applyRegenDecisions, planGraphRegeneration } from "../../src/lib/prism-graph-regen";
import JSZip from "jszip";
import {
  loadTelemetryConsent,
  setTelemetryConsent,
  shouldAskTelemetry,
  markTelemetryAsked,
} from "../../src/lib/telemetry-consent";
import { flushTelemetryQueue } from "../../src/lib/telemetry-flush";
import { loadTelemetryQueue } from "../../src/lib/telemetry-schema";
import { checkForUpdates } from "../../src/updates";
import { importFcs, buildFlowSampleRef } from "../../src/flow/fcs";
import { loadSample, getColumn, applyCompensation, sampleStats } from "../../src/flow/store";
import { resolvePopulationIndices, computePopulationStats, buildPopulationStatsTable } from "../../src/flow/stats";
import { exportGatingMl } from "../../src/flow/gating";
import {
  buildFlowContourPlot,
  buildFlowDensityPlot,
  buildFlowDotPlot,
  buildFlowHistogram,
  buildFlowPseudocolorPlot,
} from "../../src/flow/viewer";
import { exportFcs } from "../../src/flow/fcs-export";
import { loadPlotly } from "../../src/views/graphs/plotly";
import "../../src/styles.css";

declare global {
  interface Window {
    __TITER_E2E__: typeof tauriMock;
    __TITER_E2E_APP__: unknown;
  }
}

// Let the flow extension tests select an imported sample through the real store.
let selection: Pick<ReturnType<typeof useProjectActions>, "createFlowSample" | "setActiveNode" | "get" | "createGraph" | "openSelector" | "closeSelector"> | undefined;
function FlowSelectionFixture() {
  const actions = useProjectActions();
  useLayoutEffect(() => {
    selection = actions;
    return () => { selection = undefined; };
  }, [actions]);
  return null;
}

window.__TITER_E2E_APP__ = {
  mock: tauriMock,
  native: {
    isNative: native.isNative,
    alert: native.alert,
    askToSave: native.askToSave,
    confirmDelete: native.confirmDelete,
    confirmRun: native.confirmRun,
    askToUpdate: native.askToUpdate,
    pickSavePath: native.pickSavePath,
    pickFolder: native.pickFolder,
    printDocument: native.printDocument,
    writeFile: native.writeFile,
    readText: native.readText,
    moveFile: native.moveFile,
    copyTableToClipboard: native.copyTableToClipboard,
    clipboardText: native.clipboardText,
    appVersion: native.appVersion,
  },
  dialogGate,
  updates: { checkForUpdates },
  flow: {
    selectSample(ref: ReturnType<typeof buildFlowSampleRef>) {
      if (!selection) throw new Error("Project not mounted");
      const previous = selection.get().activeNodeId;
      selection.setActiveNode(selection.createFlowSample(ref));
      return previous;
    },
    selectNode(id: string | null) {
      if (!selection) throw new Error("Project not mounted");
      selection.setActiveNode(id);
    },
    // Lane B (#373 M9): child navigation + selector survival for the
    // workspace dock, through the real store.
    createChildGraph() {
      if (!selection) throw new Error("Project not mounted");
      const tableId = selection.get().activeNodeId;
      if (!tableId) throw new Error("No active table");
      return selection.createGraph(tableId, "individual");
    },
    openMarketplace() {
      if (!selection) throw new Error("Project not mounted");
      selection.openSelector({ kind: "marketplace" });
    },
    closeSelector() {
      if (!selection) throw new Error("Project not mounted");
      selection.closeSelector();
    },
    importFcs, buildFlowSampleRef, loadSample, getColumn, applyCompensation,
    sampleStats, resolvePopulationIndices, computePopulationStats,
    buildPopulationStatsTable, exportGatingMl, loadPlotly,
    buildFlowDotPlot, buildFlowDensityPlot, buildFlowContourPlot,
    buildFlowPseudocolorPlot, buildFlowHistogram, exportFcs,
  },
  DialogGate,
  SharedProcessGate,
  projectFile: { serializeProjectFile, parseProjectText },
  prism: { convertPrism, writePrism, planGraphRegeneration, applyRegenDecisions, loadZip: (b: Uint8Array) => JSZip.loadAsync(b) },
  telemetry: {
    loadTelemetryConsent,
    setTelemetryConsent,
    shouldAskTelemetry,
    markTelemetryAsked,
    flushTelemetryQueue,
    loadTelemetryQueue,
  },
};

/** Exposes the FCS import actions (File ▸ Import FCS File…) on the
 *  driver handle — the native menu has no DOM to click headless. Shares
 *  the real store; only the import actions are constructed here. */
function DocProbe() {
  const store = useProjectStore();
  const latest = useRef(store);
  latest.current = store;
  const actions = useRef<ReturnType<typeof createDocumentImportActions> | null>(null);
  if (!actions.current) {
    actions.current = createDocumentImportActions({
      latest,
      prismOrigin: { current: false },
      prompted: { current: false },
      pendingImportRef: { current: null },
      report: () => {},
      confirmDiscard: async () => true,
      setUntitled: () => {},
      setRemote: () => {},
      setPrismImported: () => {},
      setDataImported: () => {},
      setPendingImport: () => {},
      setProjectMerged: () => {},
      recordRegenPlans: () => {},
    });
  }
  (window.__TITER_E2E_APP__ as { doc?: unknown }).doc = {
    importFcs: () => actions.current!.importFcs(),
    importFcsFile: (path: string) => actions.current!.importFcsFile(path),
    // Save/reopen legs: the live project payload + the real loader.
    project: () => {
      const s = latest.current;
      return { nodes: s.nodes, rootOrder: s.rootOrder, childOrder: s.childOrder, activeNodeId: s.activeNodeId };
    },
    loadProject: (payload: Parameters<typeof store.loadProject>[0]) => latest.current.loadProject(payload),
    importWsp: () => actions.current!.importWsp(),
    importWspFile: (path: string) => actions.current!.importWspFile(path),
  };
  return null;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ProjectProvider>
      <DocProbe />
      <LayoutProvider>
        <AiChatProvider>
          <FlowSelectionFixture />
          <AppShell />
        </AiChatProvider>
      </LayoutProvider>
    </ProjectProvider>
  </StrictMode>,
);
