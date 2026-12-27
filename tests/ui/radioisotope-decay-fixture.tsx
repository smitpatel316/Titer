import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RadioisotopeDecayDialog } from "../../src/components/radioisotope-decay-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <RadioisotopeDecayDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
