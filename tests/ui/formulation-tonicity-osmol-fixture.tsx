import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FormulationTonicityOsmolDialog } from "../../src/components/formulation-tonicity-osmol-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <FormulationTonicityOsmolDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
