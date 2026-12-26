import { useState } from "react";
import { createRoot } from "react-dom/client";
import { OligoPcrDialog } from "../../src/components/oligo-pcr-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <OligoPcrDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
