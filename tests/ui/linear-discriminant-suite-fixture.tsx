import { useState } from "react";
import { createRoot } from "react-dom/client";
import { LinearDiscriminantPanel } from "../../src/components/linear-discriminant-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <LinearDiscriminantPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
