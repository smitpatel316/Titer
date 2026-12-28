import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Caco2PappEffluxDialog } from "../../src/components/caco2-papp-efflux-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <Caco2PappEffluxDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
