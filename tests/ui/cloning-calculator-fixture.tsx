import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CloningCalculatorDialog } from "../../src/components/cloning-calculator-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <CloningCalculatorDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
