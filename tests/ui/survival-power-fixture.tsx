import { createRoot } from "react-dom/client";
import { SurvivalPowerPanel } from "../../src/components/survival-power-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <SurvivalPowerPanel initialInput={{ hazardRatio: 0.5, alpha: 0.05, power: 0.8, eventProbability: 1 }} />
  </main>,
);
