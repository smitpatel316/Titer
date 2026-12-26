import { createRoot } from "react-dom/client";
import { KmLogRankPanel } from "../../src/components/km-logrank-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <KmLogRankPanel />
  </main>,
);
