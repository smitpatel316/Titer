import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BoxCoxPanel } from "../../src/components/box-cox-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <BoxCoxPanel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
