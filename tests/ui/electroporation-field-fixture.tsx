import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ElectroporationFieldDialog } from "../../src/components/electroporation-field-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main className="p-4">
      <ElectroporationFieldDialog
        open={true}
        onClose={() => {}}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
