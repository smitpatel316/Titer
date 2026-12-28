import { useState } from "react";
import { createRoot } from "react-dom/client";
import { HurdlePoissonPanel } from "../../src/components/hurdle-poisson-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <HurdlePoissonPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
