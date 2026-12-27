import { useState } from "react";
import { createRoot } from "react-dom/client";
import { LandmarkHazardPanel } from "../../src/components/landmark-hazard-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <LandmarkHazardPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
