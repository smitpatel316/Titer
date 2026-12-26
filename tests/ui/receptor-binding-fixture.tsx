import { createRoot } from "react-dom/client";
import { ReceptorBindingPanel } from "../../src/components/receptor-binding-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <ReceptorBindingPanel />
  </main>,
);
