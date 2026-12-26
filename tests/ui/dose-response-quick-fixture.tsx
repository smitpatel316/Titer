import { createRoot } from "react-dom/client";
import { DoseResponseQuickPanel } from "../../src/components/dose-response-quick-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <DoseResponseQuickPanel />
  </main>,
);
