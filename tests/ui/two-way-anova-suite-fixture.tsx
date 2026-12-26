import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TwoWayAnovaPanel } from "../../src/components/two-way-anova-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <TwoWayAnovaPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
