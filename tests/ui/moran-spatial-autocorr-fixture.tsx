import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MoranSpatialPanel } from "../../src/components/moran-spatial-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <MoranSpatialPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
