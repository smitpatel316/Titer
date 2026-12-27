import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CryoLyoFormulationDialog } from "../../src/components/cryo-lyo-formulation-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <CryoLyoFormulationDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
