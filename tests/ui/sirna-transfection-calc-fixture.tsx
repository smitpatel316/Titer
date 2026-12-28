import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SirnaTransfectionDialog } from "../../src/components/sirna-transfection-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <SirnaTransfectionDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
