import { createRoot } from "react-dom/client";
import { GrowthKineticsPanel } from "../../src/components/growth-kinetics-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <GrowthKineticsPanel />
  </main>,
);
