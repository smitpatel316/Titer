import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SequentialSprtWaldPanel } from "../../src/components/sequential-sprt-wald-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <SequentialSprtWaldPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
