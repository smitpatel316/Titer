import { createRoot } from "react-dom/client";
import { DiagnosticAccuracyPanel } from "../../src/components/diagnostic-accuracy-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <DiagnosticAccuracyPanel initialCounts={{ tp: 85, fn: 15, fp: 10, tn: 90 }} initialPrevalence={0.5} />
  </main>,
);
