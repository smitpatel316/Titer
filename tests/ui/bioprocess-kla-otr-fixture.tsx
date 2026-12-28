import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BioprocessKlaOtrDialog } from "../../src/components/bioprocess-kla-otr-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <BioprocessKlaOtrDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
