import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MicrobiologyTiterDialog } from "../../src/components/microbiology-titer-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <MicrobiologyTiterDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
