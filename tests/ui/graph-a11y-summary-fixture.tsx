import { createRoot } from "react-dom/client";
import { GraphA11ySummary } from "../../src/views/graphs/graph-a11y-summary";
import "../../src/styles.css";

createRoot(document.getElementById("root")!).render(
  <GraphA11ySummary
    title="Viability Assay"
    graphType="mean-error"
    xLabel="Group"
    yLabel="Viability (%)"
    data={{
      columns: ["Title", "Vehicle", "Drug"],
      rows: [
        ["1", "98", "42"],
        ["2", "102", "38"],
        ["3", "100", "40"],
      ],
    }}
  />,
);
