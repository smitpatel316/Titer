import { createRoot } from "react-dom/client";
import { AlphaDivergenceDiscretePanel } from "../../src/components/alpha-divergence-discrete-panel";
createRoot(document.getElementById("root")!).render(<AlphaDivergenceDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
