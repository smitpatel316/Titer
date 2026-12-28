import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SilacTmtProteomicsDialog } from "../../src/components/silac-tmt-proteomics-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <SilacTmtProteomicsDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
