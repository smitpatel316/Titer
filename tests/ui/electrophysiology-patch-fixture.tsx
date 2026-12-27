import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ElectrophysiologyPatchDialog } from "../../src/components/electrophysiology-patch-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ElectrophysiologyPatchDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
