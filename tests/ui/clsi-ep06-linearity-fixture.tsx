import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ClsiEp06LinearityPanel } from "../../src/components/clsi-ep06-linearity-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ClsiEp06LinearityPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
