import { createRoot } from "react-dom/client";
import { ProportionTrendPanel } from "../../src/components/proportion-trend-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <ProportionTrendPanel />
  </main>,
);
