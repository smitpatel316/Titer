import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BenchBiophysicsDialog } from "../../src/components/bench-biophysics-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <BenchBiophysicsDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
