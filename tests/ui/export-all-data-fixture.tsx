// The Tauri mock MUST load first (see tauri-internals-mock.ts): the app's
// `native` module reads `isNative` once at load time.
import "./tauri-internals-mock";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ExportAllDataDialog } from "../../src/components/export-all-data-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

// Seq 946 fixture: the bulk table-data export dialog over a project with a
// duplicated table name, an Excel-oversize table (16,385 columns — the xlsx
// plan must skip it by name) and a table with an over-long cell (past
// Excel's 32,767-character limit — the batch must skip it, not fail), plus
// two live Plotly probes that draw the new axis number formats (power and
// uppercase E, seq 946) through the real `applyNumberFormats` path.
function AxisProbe({ testId, format }: { testId: string; format: "power" | "scientificE" }) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    let alive = true;
    void (async () => {
      const el = ref.current;
      if (!el) return;
      const { loadPlotly } = await import("../../src/views/graphs/plotly");
      const { applyNumberFormats } = await import("../../src/views/graphs/plot-helpers");
      const fig = {
        data: [{ x: [0, 1_000_000], y: [0, 1], type: "scatter", mode: "lines" }],
        layout: {
          xaxis: { type: "linear", exponentformat: "none", range: [0, 1_000_000] },
          yaxis: { type: "linear", exponentformat: "none", range: [0, 1] },
          width: 640,
          height: 360,
        },
      };
      applyNumberFormats(fig as never, { xNumberFormat: { format } } as never);
      const Plotly = await loadPlotly();
      if (alive) await Plotly.react(el, fig.data as never[], fig.layout as never, { displayModeBar: false });
    })();
    return () => {
      alive = false;
    };
  }, [format]);
  return <div ref={ref} data-testid={testId} style={{ width: 640, height: 360 }} />;
}

function Harness() {
  const { loadProject, openSelector, selector } = useProjectStore();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose",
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
        t2: {
          id: "t2",
          type: "table",
          name: "Dose",
          tableType: "column",
          parentId: null,
          data: { columns: ["Title", "A"], rows: [["x", "42"]] },
        },
        t3: {
          id: "t3",
          type: "table",
          name: "Wide",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", ...Array.from({ length: 16_384 }, () => "c")],
            rows: [Array.from({ length: 16_385 }, () => "1")],
          },
        },
        t4: {
          id: "t4",
          type: "table",
          name: "Bigcell",
          tableType: "column",
          parentId: null,
          data: { columns: ["Title", "A"], rows: [["r", "x".repeat(32_768)]] },
        },
      },
      rootOrder: ["t1", "t2", "t3", "t4"],
      childOrder: { t1: [], t2: [], t3: [], t4: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="flex flex-col gap-2 p-4">
      <button type="button" onClick={() => openSelector({ kind: "export-all-data" })}>
        Open Export All Data
      </button>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <AxisProbe testId="axis-power" format="power" />
      <AxisProbe testId="axis-scientifice" format="scientificE" />
      <ExportAllDataDialog />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
