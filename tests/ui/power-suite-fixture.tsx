import { createRoot } from "react-dom/client";
import { PowerSuitePanel } from "../../src/components/power-suite-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <PowerSuitePanel />
  </main>,
);
