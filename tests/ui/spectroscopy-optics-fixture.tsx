import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SpectroscopyOpticsDialog } from "../../src/components/spectroscopy-optics-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <SpectroscopyOpticsDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
