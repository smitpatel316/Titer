import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CellCycleDoublingFlowDialog } from "../../src/components/cell-cycle-doubling-flow-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <CellCycleDoublingFlowDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
