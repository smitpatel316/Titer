import { createRoot } from "react-dom/client";
import { MetaDiagnosticsPanel } from "../../src/components/meta-diagnostics-panel";
import type { MetaStudy } from "../../src/stats/column/meta-analysis";

const STUDIES: MetaStudy[] = [
  { name: "Trial A", effect: 0.40, se: 0.12 },
  { name: "Trial B", effect: 0.42, se: 0.11 },
  { name: "Trial C", effect: 0.38, se: 0.13 },
  { name: "Trial D", effect: 0.41, se: 0.12 },
  { name: "Outlier E", effect: 1.85, se: 0.10 },
];

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <MetaDiagnosticsPanel studies={STUDIES} method="reml" />
  </main>,
);
