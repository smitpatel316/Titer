import { createRoot } from "react-dom/client";
import { ExpDecayPanel } from "../../src/components/exp-decay-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <ExpDecayPanel />
  </main>,
);
