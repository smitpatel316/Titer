import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PcrTouchdownAnnealingDialog } from "../../src/components/pcr-touchdown-annealing-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <PcrTouchdownAnnealingDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
