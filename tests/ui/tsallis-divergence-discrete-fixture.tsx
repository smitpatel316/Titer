import { createRoot } from "react-dom/client";
import { TsallisDivergenceDiscretePanel } from "../../src/components/tsallis-divergence-discrete-panel";
createRoot(document.getElementById("root")!).render(<TsallisDivergenceDiscretePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
