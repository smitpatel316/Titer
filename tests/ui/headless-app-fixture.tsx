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
import { ProjectProvider, useProjectActions } from "../../src/store/use-project-store";
import { LayoutProvider } from "../../src/store/use-layout";
import { AiChatProvider } from "../../src/store/use-ai-chat";
import { AppShell } from "../../src/components/app-shell";
import * as native from "../../src/native";
import { DialogGate, SharedProcessGate, dialogGate } from "../../src/lib/dialog-gate";
import { serializeProjectFile, parseProjectText } from "../../src/lib/project-file";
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
import { loadPlotly } from "../../src/views/graphs/plotly";
import "../../src/styles.css";

declare global {
  interface Window {
    __TITER_E2E__: typeof tauriMock;
    __TITER_E2E_APP__: unknown;
  }
}

// Let the flow extension tests select an imported sample through the real store.
let selection: Pick<ReturnType<typeof useProjectActions>, "createFlowSample" | "setActiveNode" | "get"> | undefined;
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
    importFcs, buildFlowSampleRef, loadSample, getColumn, applyCompensation,
    sampleStats, resolvePopulationIndices, computePopulationStats,
    buildPopulationStatsTable, exportGatingMl, loadPlotly,
  },
  DialogGate,
  SharedProcessGate,
  projectFile: { serializeProjectFile, parseProjectText },
  telemetry: {
    loadTelemetryConsent,
    setTelemetryConsent,
    shouldAskTelemetry,
    markTelemetryAsked,
    flushTelemetryQueue,
    loadTelemetryQueue,
  },
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ProjectProvider>
      <LayoutProvider>
        <AiChatProvider>
          <FlowSelectionFixture />
          <AppShell />
        </AiChatProvider>
      </LayoutProvider>
    </ProjectProvider>
  </StrictMode>,
);
