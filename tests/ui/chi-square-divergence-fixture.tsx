import { createRoot } from "react-dom/client";
import { ChiSquareDivergencePanel } from "../../src/components/chi-square-divergence-panel";
createRoot(document.getElementById("root")!).render(<ChiSquareDivergencePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
