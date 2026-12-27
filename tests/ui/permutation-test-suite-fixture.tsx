import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PermutationTestPanel } from "../../src/components/permutation-test-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <PermutationTestPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
