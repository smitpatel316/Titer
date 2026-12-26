import { createRoot } from "react-dom/client";
import { PoissonRatesPanel } from "../../src/components/poisson-rates-panel";

createRoot(document.getElementById("root")!).render(
  <main className="p-4">
    <PoissonRatesPanel />
  </main>,
);
