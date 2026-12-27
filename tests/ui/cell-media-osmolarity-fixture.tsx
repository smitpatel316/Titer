import { useState } from "react";
import { createRoot } from "react-dom/client";
import { CellMediaOsmolarityDialog } from "../../src/components/cell-media-osmolarity-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <CellMediaOsmolarityDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
