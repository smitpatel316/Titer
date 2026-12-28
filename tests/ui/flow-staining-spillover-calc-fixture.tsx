import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FlowStainingSpilloverDialog } from "../../src/components/flow-staining-spillover-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <FlowStainingSpilloverDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
