import { useState } from "react";
import { createRoot } from "react-dom/client";
import { WeightedKappaGwetPanel } from "../../src/components/weighted-kappa-gwet-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <WeightedKappaGwetPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
