import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FirthLogisticPanel } from "../../src/components/firth-logistic-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <FirthLogisticPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
