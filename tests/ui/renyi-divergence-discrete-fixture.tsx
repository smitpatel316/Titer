import { createRoot } from "react-dom/client";
import { RenyiDivergenceDiscretePanel } from "../../src/components/renyi-divergence-discrete-panel";
createRoot(document.getElementById("root")!).render(<RenyiDivergenceDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
