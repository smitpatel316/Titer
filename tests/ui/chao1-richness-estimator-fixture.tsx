import { createRoot } from "react-dom/client";
import { Chao1RichnessEstimatorPanel } from "../../src/components/chao1-richness-estimator-panel";
createRoot(document.getElementById("root")!).render(<Chao1RichnessEstimatorPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
