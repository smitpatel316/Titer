import { useState } from "react";
import { createRoot } from "react-dom/client";
import { NelsonAalenHazardPanel } from "../../src/components/nelson-aalen-hazard-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <NelsonAalenHazardPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
