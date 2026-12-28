import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MantelCoxTrendPanel } from "../../src/components/mantel-cox-trend-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <MantelCoxTrendPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
