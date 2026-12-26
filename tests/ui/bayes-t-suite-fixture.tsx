import { createRoot } from "react-dom/client";
import { BayesTPanel } from "../../src/components/bayes-t-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <BayesTPanel />
  </main>,
);
