import { useState } from "react";
import { createRoot } from "react-dom/client";
import { NanoparticleEncapsulationDialog } from "../../src/components/nanoparticle-encapsulation-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <NanoparticleEncapsulationDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
