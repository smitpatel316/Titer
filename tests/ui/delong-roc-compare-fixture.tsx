import { useState } from "react";
import { createRoot } from "react-dom/client";
import { DelongRocComparePanel } from "../../src/components/delong-roc-compare-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <DelongRocComparePanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
