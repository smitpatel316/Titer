import { createRoot } from "react-dom/client";
import { PairedProportionsPanel } from "../../src/components/paired-proportions-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <PairedProportionsPanel />
  </main>,
);
