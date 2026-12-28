import { useState } from "react";
import { createRoot } from "react-dom/client";
import { BufferIonicStrengthDialog } from "../../src/components/buffer-ionic-strength-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <BufferIonicStrengthDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
