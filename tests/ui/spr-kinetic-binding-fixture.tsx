import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SprKineticBindingDialog } from "../../src/components/spr-kinetic-binding-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <SprKineticBindingDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
