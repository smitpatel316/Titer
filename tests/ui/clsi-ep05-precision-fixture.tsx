import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ClsiEp05PrecisionPanel } from "../../src/components/clsi-ep05-precision-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ClsiEp05PrecisionPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
