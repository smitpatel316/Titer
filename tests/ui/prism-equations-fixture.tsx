import { writePrism } from "../../src/lib/prism-write";

// E2E leg (mocked bridge): a cubic + Michaelis-Menten fit must WRITE to
// .prism in the real renderer, not land in analysesNotWritten (seq 289).
const project = {
  nodes: {
    t_xy: { id: "t_xy", type: "table", name: "XY", parentId: null, tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"], ["r2", "2", "4"]] } },
    a_cubic: { id: "a_cubic", type: "analysis", name: "Cubic fit", parentId: "t_xy",
      analysisType: "nonlinear-regression", analysisParams: { model: "cubic" } },
    a_mm: { id: "a_mm", type: "analysis", name: "MM fit", parentId: "t_xy",
      analysisType: "nonlinear-regression", analysisParams: { model: "michaelis-menten" } },
  },
  rootOrder: ["t_xy"],
  childOrder: { t_xy: ["a_cubic", "a_mm"], a_cubic: [], a_mm: [] },
  activeNodeId: "t_xy",
};
void writePrism(project as never, "2.15.0").then((written) => {
  document.getElementById("root")!.textContent =
    written.report.analysesNotWritten.length === 0
      ? `prism-equations-ok ${written.bytes.length}`
      : `dropped: ${written.report.analysesNotWritten.join("; ")}`;
});
