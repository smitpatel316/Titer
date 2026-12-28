import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FunnelEggerBiasPanel } from "../../src/components/funnel-egger-bias-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <FunnelEggerBiasPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
