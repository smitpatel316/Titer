import { createRoot } from "react-dom/client";
import { PlateQcPanel } from "../../src/components/plate-qc-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <PlateQcPanel
      input={{
        positiveControls: [98, 100, 102],
        negativeControls: [8, 10, 12],
        edgeValues: [82, 84],
        interiorValues: [100, 100],
      }}
    />
  </main>,
);
