import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlasmidCopyLigationDialog } from "../../src/components/plasmid-copy-ligation-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <PlasmidCopyLigationDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
