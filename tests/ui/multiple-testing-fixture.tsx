import { useState } from "react";
import { createRoot } from "react-dom/client";
import { VolcanoSummaryPanel } from "../../src/components/volcano-summary-panel";
import type { VolcanoFeatureInput } from "../../src/stats/column/multiple-testing";

const FEATURES: VolcanoFeatureInput[] = [
  { feature: "G1", log2Fc: 2.5, pValue: 0.001 },
  { feature: "G2", log2Fc: -1.8, pValue: 0.015 },
  { feature: "G3", log2Fc: 1.3, pValue: 0.02 },
  { feature: "G4", log2Fc: 0.3, pValue: 0.002 },
  { feature: "G5", log2Fc: 2.1, pValue: 0.5 },
];

function Fixture() {
  const [exported, setExported] = useState("none");
  return (
    <main className="p-4">
      <VolcanoSummaryPanel
        inputs={FEATURES}
        onExportHits={(hits) => setExported(hits.map((h) => h.feature).join(","))}
      />
      <p id="exported">{exported}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
