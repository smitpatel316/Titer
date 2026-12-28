import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ViabilityIc50Dialog } from "../../src/components/viability-ic50-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ViabilityIc50Dialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
