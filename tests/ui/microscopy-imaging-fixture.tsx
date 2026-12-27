import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MicroscopyImagingDialog } from "../../src/components/microscopy-imaging-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <MicroscopyImagingDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
