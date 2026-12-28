import { useState } from "react";
import { createRoot } from "react-dom/client";
import { KaplanMeierSampleAccrualPanel } from "../../src/components/kaplan-meier-sample-accrual-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <KaplanMeierSampleAccrualPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
