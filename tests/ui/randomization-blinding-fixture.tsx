import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RandomizationDialog } from "../../src/components/randomization-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <RandomizationDialog
        open
        onClose={() => undefined}
        onCreateTable={(t, kind) => setCreated(`${kind}:${t.columns.join(",")}`)}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
