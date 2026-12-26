import { createRoot } from "react-dom/client";
import { RiskRatioPanel } from "../../src/components/risk-ratio-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <RiskRatioPanel />
  </main>,
);
