import { useState } from "react";
import { createRoot } from "react-dom/client";
import { GelElectrophoresisDialog } from "../../src/components/gel-electrophoresis-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <GelElectrophoresisDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
