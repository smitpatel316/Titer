import { createRoot } from "react-dom/client";
import { AssumptionDiagnosticsPanel } from "../../src/components/assumption-diagnostics-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <AssumptionDiagnosticsPanel />
  </main>,
);
