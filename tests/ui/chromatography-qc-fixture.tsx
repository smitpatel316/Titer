import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ChromatographyQcDialog } from "../../src/components/chromatography-qc-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <ChromatographyQcDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
