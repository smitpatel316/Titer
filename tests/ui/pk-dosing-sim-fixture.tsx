import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PkDosingPanel } from "../../src/components/pk-dosing-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <PkDosingPanel onCreateTable={(t) => setCreated(`${t.rows.length}:${t.columns.join(",")}`)} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
