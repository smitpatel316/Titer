// Menus/toolbars keyboard fixture (lane L3): mounts the real in-window
// menu-like surfaces — the drawing toolbars, the Segmented pill, the
// project TabBar, the Navigator tree, the status-bar Linked menu button,
// the UniversalModal picker, and an analysis results tab strip — so the
// spec can drive them keyboard-only. Native app menus and native popup
// menus (src/native.ts popupMenu) are no-ops in the web build; those
// surfaces are pinned here only through their invokers' semantics.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DrawingBar, DrawingStyle } from "../../src/views/graphs/drawings/drawing-bar";
import type { DrawTool } from "../../src/views/graphs/drawings/drawings";
import { Segmented } from "../../src/ui/controls";
import { TabBar } from "../../src/components/tab-bar";
import { ProjectSidebar } from "../../src/components/project-sidebar";
import { StatusBar } from "../../src/components/status-bar";
import { UniversalModal } from "../../src/components/universal-modal";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import type { AnyAnalysisResult } from "../../src/views/analyses";
import { LayoutProvider } from "../../src/store/use-layout";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
import type { Drawing, GraphPalette } from "../../src/store/types";
import "../../src/styles.css";

const PALETTE = { name: "Fixture", kind: "categorical", colors: ["#333333", "#777777"] } as unknown as GraphPalette;

const DRAWING: Drawing = {
  kind: "line",
  x0: 0,
  y0: 0,
  x1: 100,
  y1: 40,
  width: 2,
  dash: "solid",
  color: "#333333",
  text: "Note",
};

// Two result tabs (Normality + Best-fit values), per resultTabs().
const RESULT = {
  testType: "fixture-plugin",
  stats: [],
  groups: [],
  notes: "",
  summary: "",
  normality: [{ group: "Ctrl", w: 0.92, p: 0.41, logW: null, logP: null }],
  fit: { sets: ["S1"], rows: [{ label: "EC50", values: [1.21] }] },
} as unknown as AnyAnalysisResult;

function Harness() {
  const { loadProject } = useProjectStore();
  const actions = useProjectActions();
  const [tool, setTool] = React.useState<DrawTool>("select");
  const [segment, setSegment] = React.useState("beta");
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [picked, setPicked] = React.useState("");
  const [filterPickerOpen, setFilterPickerOpen] = React.useState(false);
  const [filterPicked, setFilterPicked] = React.useState("");

  React.useEffect(() => {
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated"],
            rows: [
              ["R1", "10", "14"],
              ["R2", "11", "15"],
            ],
          },
        },
        a1: {
          id: "a1",
          type: "analysis",
          name: "T-test",
          parentId: "t1",
          analysisType: "compare-two-groups",
          analysisParams: {},
        },
        i1: {
          id: "i1",
          type: "info",
          name: "Notes",
          parentId: null,
          info: { constants: [], notes: "", linkedTableId: "t1" },
        },
      },
      rootOrder: ["t1", "i1"],
      childOrder: { t1: ["a1"] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="flex flex-col gap-6 p-4">
      <section data-testid="drawing-bar-section">
        <DrawingBar tool={tool} onTool={setTool} />
        <p data-testid="drawing-tool">{tool}</p>
      </section>

      <section data-testid="drawing-style-section">
        <DrawingStyle drawing={DRAWING} palette={PALETTE} fontSize={12} typing={0} onChange={() => {}} onDelete={() => {}} />
      </section>

      <section data-testid="segmented-section">
        <Segmented
          value={segment}
          onChange={setSegment}
          options={[
            { value: "alpha", label: "Alpha" },
            { value: "beta", label: "Beta" },
            { value: "gamma", label: "Gamma" },
          ]}
        />
      </section>

      <section data-testid="tabbar-section">
        <button type="button" onClick={() => actions.openTab()}>
          Add tab
        </button>
        {/* Lane E (seq 783): record close requests so the spec can pin
            keyboard close (Delete on the focused tab) — additive only. */}
        <TabBar
          onRequestCloseTab={(id) => {
            document.getElementById("closed-tab")!.textContent = id;
            // Sweep 129 L3: actually close, so the focus-after-close
            // pin drives the real unmount.
            actions.closeTab(id);
          }}
          onRequestNewTab={() => {}}
        />
        <span id="closed-tab" data-testid="closed-tab" />
      </section>

      <section data-testid="sidebar-section" className="flex h-[420px]">
        <ProjectSidebar />
      </section>

      <section data-testid="statusbar-section">
        <StatusBar />
      </section>

      <section data-testid="modal-section">
        <button type="button" onClick={() => setPickerOpen(true)}>
          Open picker
        </button>
        <p data-testid="picked">{picked}</p>
        <UniversalModal
          open={pickerOpen}
          title="Pick one"
          options={[
            { value: "alpha", label: "Alpha" },
            { value: "beta", label: "Beta" },
            { value: "gamma", label: "Gamma" },
          ]}
          onSelect={(value) => {
            setPicked(value);
            setPickerOpen(false);
          }}
          onClose={() => setPickerOpen(false)}
        />
      </section>

      {/* Sweep 129 L6: >8 options, so the filter field renders. */}
      <section data-testid="filter-modal-section">
        <button type="button" onClick={() => setFilterPickerOpen(true)}>
          Open filter picker
        </button>
        <p data-testid="filter-picked">{filterPicked}</p>
        <UniversalModal
          open={filterPickerOpen}
          title="Pick a fruit"
          options={[
            { value: "apple", label: "Apple" },
            { value: "apricot", label: "Apricot" },
            { value: "banana", label: "Banana" },
            { value: "cherry", label: "Cherry" },
            { value: "grape", label: "Grape" },
            { value: "kiwi", label: "Kiwi" },
            { value: "lemon", label: "Lemon" },
            { value: "mango", label: "Mango" },
            { value: "peach", label: "Peach" },
            { value: "pear", label: "Pear" },
          ]}
          onSelect={(value) => {
            setFilterPicked(value);
            setFilterPickerOpen(false);
          }}
          onClose={() => setFilterPickerOpen(false)}
        />
      </section>

      <section data-testid="results-section">
        <AnalysisResultsView result={RESULT} />
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <Harness />
    </LayoutProvider>
  </ProjectProvider>,
);
