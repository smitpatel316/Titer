import { createRoot } from "react-dom/client";
import { NonInferiorityPanel } from "../../src/components/noninferiority-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <NonInferiorityPanel />
  </main>,
);
