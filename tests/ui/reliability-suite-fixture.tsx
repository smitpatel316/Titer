import { createRoot } from "react-dom/client";
import { ReliabilitySuitePanel } from "../../src/components/reliability-suite-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <ReliabilitySuitePanel />
  </main>,
);
