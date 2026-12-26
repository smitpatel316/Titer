import { createRoot } from "react-dom/client";
import { RocCutoffPanel } from "../../src/components/roc-cutoff-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <RocCutoffPanel />
  </main>,
);
