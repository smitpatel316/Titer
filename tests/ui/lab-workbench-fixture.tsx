import { useState } from "react";
import { createRoot } from "react-dom/client";
import { LabWorkbenchDialog } from "../../src/components/lab-workbench-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <LabWorkbenchDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
