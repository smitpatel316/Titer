import { useState } from "react";
import { createRoot } from "react-dom/client";
import { PlateLayoutDialog } from "../../src/components/plate-layout-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <PlateLayoutDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(`${t.rows.length}:${t.columns.join(",")}`)}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
