import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BufferCalculatorDialog } from "../../src/components/buffer-calculator-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <BufferCalculatorDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
