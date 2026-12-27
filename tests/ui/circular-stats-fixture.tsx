import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CircularStatsPanel } from "../../src/components/circular-stats-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <CircularStatsPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
