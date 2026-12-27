import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SingleCellDepthDialog } from "../../src/components/single-cell-depth-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <SingleCellDepthDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
