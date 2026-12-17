// Seq 938 fixture: the real compare-two-groups wizard (params capture) plus
// the real results view fed by the production spec's own rows()/notes() over
// canned R values — the mocked-bridge E2E pattern (no R runs headless).
import "./tauri-internals-mock";
import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AnalysisWizard } from "../../src/views/analyses/analysis-wizard";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import type { AnyAnalysisResult } from "../../src/views/analyses";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { compareTwoGroupsSpec } from "../../src/stats/column/compare-two-groups";
import type { Column, GroupDescriptives } from "../../src/stats/types";
import "../../src/styles.css";

const PARAMS = {
  paired: false,
  gaussian: true,
  equalVariance: true,
  ratio: false,
  tails: "two-sided" as const,
  bayesFactor: true,
  equivalenceLower: 0,
  equivalenceUpper: 3,
};

// The R values a pooled Student t test at t = 3, df = 23 returns.
const V: Record<string, number | null> = {
  t: 3, df: 23, p: 0.0061, md: 1.5, ci_lo: 0.46, ci_hi: 2.54, r2: 0.281,
  d: 1.2, g: 1.158, gl: 1.1, dLo: 0.4, dHi: 2.0, gLo: 0.386, gHi: 1.932,
  glLo: 0.32, glHi: 1.6, F: 1.3, Fdfn: 24, Fdfd: 24, Fp: 0.5, Finf: null,
};
const DESCRIBED: GroupDescriptives[] = [
  { name: "Ctrl", mean: 10, sd: 1.25, sem: 0.25, median: 10, n: 25 },
  { name: "Treated", mean: 8.5, sd: 1.25, sem: 0.25, median: 8.5, n: 25 },
];
const stubColumn = (name: string): Column =>
  ({
    name,
    values: Array.from({ length: 25 }, (_, i) => i),
    rows: Array.from({ length: 25 }, (_, i) => i),
  }) as unknown as Column;

const RESULT = {
  testType: "compare-two-groups",
  subtitle: compareTwoGroupsSpec.subtitle?.(PARAMS),
  stats: compareTwoGroupsSpec.rows(V, DESCRIBED, PARAMS),
  groups: DESCRIBED,
  notes:
    typeof compareTwoGroupsSpec.notes === "function"
      ? compareTwoGroupsSpec.notes(PARAMS, [
          { name: "Ctrl", values: Array.from({ length: 25 }, (_, i) => 10 + (i % 5) * 0.1) },
          { name: "Treated", values: Array.from({ length: 25 }, (_, i) => 8.5 + (i % 5) * 0.1) },
        ], [stubColumn("Ctrl"), stubColumn("Treated")])
      : "",
  summary: "",
} as unknown as AnyAnalysisResult;

function Harness() {
  const { loadProject, openSelector, nodes, selector } = useProjectStore();

  useEffect(() => {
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
              ["R3", "12", "16"],
              ["R4", "13", "17"],
            ],
          },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  const analyses = Object.values(nodes)
    .filter((n) => n.type === "analysis")
    .map((n) => ({
      id: n.id,
      analysisType: n.analysisType,
      analysisParams: n.analysisParams,
    }));

  return (
    <div className="p-4 flex flex-col gap-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => openSelector({ kind: "analysis-params", tableId: "t1", testType: "compare-two-groups" })}
        >
          Open Compare Two Groups
        </button>
      </div>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <pre data-testid="analyses-json">{JSON.stringify(analyses)}</pre>
      <AnalysisWizard />
      <section data-testid="results-section">
        <AnalysisResultsView result={RESULT} />
      </section>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
