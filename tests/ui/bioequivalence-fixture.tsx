import { createRoot } from "react-dom/client";
import { BioequivalencePanel } from "../../src/components/bioequivalence-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <BioequivalencePanel
      initialInput={{
        parameterName: "AUC0-inf",
        testValues: [115, 118, 116, 117, 116, 118],
        referenceValues: [100, 101, 100, 101, 100, 101],
      }}
    />
  </main>,
);
