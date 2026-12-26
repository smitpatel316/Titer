import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ElisaCurveDialog } from "../../src/components/elisa-curve-dialog";

const yOf = (x: number) => (x === 0 ? 0.08 : 2.5 + (0.08 - 2.5) / (1 + (x / 50) ** -1.1));
const STANDARDS = [0, 1, 5, 20, 50, 200, 1000].map((c) => ({
  concentration: c,
  signals: [yOf(c), yOf(c)],
}));
const UNKNOWNS = [
  { sample: "U1", group: "Treated", signals: [yOf(50)], dilutionFactor: 2 },
  { sample: "Low1", group: "Control", signals: [yOf(0.2)] },
];

function Fixture() {
  const [created, setCreated] = useState("none");
  return (
    <main>
      <ElisaCurveDialog
        open
        onClose={() => undefined}
        standards={STANDARDS}
        unknowns={UNKNOWNS}
        onCreateTable={(t) => setCreated(t.columns.join(","))}
      />
      <p id="created">{created}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
