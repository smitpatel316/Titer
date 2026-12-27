import { useState } from "react";
import { createRoot } from "react-dom/client";
import { LipidNanoparticleDialog } from "../../src/components/lipid-nanoparticle-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <LipidNanoparticleDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
