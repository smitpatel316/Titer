import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QpcrDialog } from "../../src/components/qpcr-dialog";
import type { QpcrSampleInput } from "../../src/lib/qpcr-ddct";

const INPUTS: QpcrSampleInput[] = [
  { sample: "Ctrl1", group: "Control", targetCts: [25, 25], referenceCts: [20, 20] },
  { sample: "Drug1", group: "Treated", targetCts: [24, 24], referenceCts: [20, 20] },
  { sample: "Late1", group: "Treated", targetCts: [36, 37], referenceCts: [20, 20] },
];

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <QpcrDialog
        open
        onClose={() => undefined}
        inputs={INPUTS}
        defaultControlGroup="Control"
        onCreateTable={(table) => setCreated(table.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
