import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BiophysicsThermoDialog } from "../../src/components/biophysics-thermo-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <BiophysicsThermoDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
