import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CoxPhSchoenfeldPanel } from "../../src/components/cox-ph-schoenfeld-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <CoxPhSchoenfeldPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
