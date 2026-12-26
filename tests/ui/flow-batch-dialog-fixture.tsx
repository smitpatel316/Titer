import { useState } from "react";
import { createRoot } from "react-dom/client";
import type { BatchGateSample } from "../../src/flow/batch-gate";
import { FlowBatchDialog } from "../../src/flow/flow-batch-dialog";

const SAMPLES: BatchGateSample[] = [
  {
    sampleName: "Ctrl_1",
    group: "Control",
    totalEvents: 2000,
    populations: [
      { name: "Live", count: 1800 },
      { name: "CD3+", parentName: "Live", count: 900 },
    ],
  },
  {
    sampleName: "Low_1",
    group: "Treated",
    totalEvents: 50,
    populations: [
      { name: "Live", count: 30 },
      { name: "CD3+", parentName: "Live", count: 15 },
    ],
  },
];

function Fixture() {
  const [createdRows, setCreatedRows] = useState("none");
  return (
    <main>
      <FlowBatchDialog
        open
        onClose={() => undefined}
        samples={SAMPLES}
        minEvents={100}
        onCreateTable={(table) => setCreatedRows(table.rows.map((r) => r[0]).join(","))}
      />
      <p id="created">{createdRows}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
