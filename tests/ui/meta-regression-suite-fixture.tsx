import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MetaRegressionPanel } from "../../src/components/meta-regression-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <MetaRegressionPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
