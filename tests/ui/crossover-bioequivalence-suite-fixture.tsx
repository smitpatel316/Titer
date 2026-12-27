import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CrossoverBioequivalencePanel } from "../../src/components/crossover-bioequivalence-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <CrossoverBioequivalencePanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
