import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RsmQuadraticPanel } from "../../src/components/rsm-quadratic-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <RsmQuadraticPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
