import { useState } from "react";
import { createRoot } from "react-dom/client";
import { FlowCompDialog } from "../../src/flow/flow-comp-dialog";

function Fixture() {
  const [open, setOpen] = useState(true);
  const [applied, setApplied] = useState("none");
  return (
    <main>
      <FlowCompDialog
        open={open}
        onClose={() => setOpen(false)}
        channels={["FITC", "PE"]}
        initialMatrix={[
          [1, 0.2],
          [0.05, 1],
        ]}
        onApply={(_m, report) => {
          setApplied(String(report.ok));
          setOpen(false);
        }}
      />
      <p id="applied">{applied}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
