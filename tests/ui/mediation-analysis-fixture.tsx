import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MediationAnalysisPanel } from "../../src/components/mediation-analysis-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <MediationAnalysisPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
