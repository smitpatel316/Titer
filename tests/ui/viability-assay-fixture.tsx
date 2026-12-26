import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ViabilityAssayDialog } from "../../src/components/viability-assay-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <ViabilityAssayDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
