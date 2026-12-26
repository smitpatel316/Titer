import { useState } from "react";
import { createRoot } from "react-dom/client";
import { SerialDilutionDialog } from "../../src/components/serial-dilution-dialog";

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <SerialDilutionDialog
        open
        onClose={() => undefined}
        initialInput={{
          topConcentration: 90,
          stockConcentration: 9000,
          dilutionFactor: 3,
          steps: 4,
          replicates: 2,
          wellVolumeUl: 100,
          unit: "nM",
        }}
        onCreateTable={(t) => setCreated(`${t.columns.join(",")}|${t.rows.length}`)}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
