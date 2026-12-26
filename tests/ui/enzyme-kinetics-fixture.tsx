import { createRoot } from "react-dom/client";
import { EnzymeKineticsPanel } from "../../src/components/enzyme-kinetics-panel";

const POINTS = [0, 2, 5, 10, 15, 30, 60, 120].map((s) => ({
  substrate: s,
  velocity: s === 0 ? 0 : (120 * s) / (15 + s),
}));

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <EnzymeKineticsPanel points={POINTS} />
  </main>,
);
