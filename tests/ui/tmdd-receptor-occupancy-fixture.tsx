import { useState } from "react";
import { createRoot } from "react-dom/client";
import { TmddReceptorOccupancyDialog } from "../../src/components/tmdd-receptor-occupancy-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <TmddReceptorOccupancyDialog
        open
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
