import { createRoot } from "react-dom/client";
import { NonparamRankPanel } from "../../src/components/nonparam-rank-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <NonparamRankPanel />
  </main>,
);
