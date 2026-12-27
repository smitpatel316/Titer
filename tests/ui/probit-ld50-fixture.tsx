import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProbitLd50Panel } from "../../src/components/probit-ld50-panel";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ProbitLd50Panel onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
