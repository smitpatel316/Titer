import { useState } from "react";
import { createRoot } from "react-dom/client";
import { LcmsMatrixRecoveryDialog } from "../../src/components/lcms-matrix-recovery-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <LcmsMatrixRecoveryDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
