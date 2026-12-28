import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QpcrEfficiencyDialog } from "../../src/components/qpcr-efficiency-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <QpcrEfficiencyDialog open onClose={() => {}} onCreateTable={(t) => setCreated(t.columns.join(","))} />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
