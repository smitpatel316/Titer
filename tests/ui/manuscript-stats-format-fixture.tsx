import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ManuscriptStatsDialog } from "../../src/components/manuscript-stats-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <ManuscriptStatsDialog
        open
        onClose={() => undefined}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
