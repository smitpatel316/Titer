import { createRoot } from "react-dom/client";
import { Wasserstein1dDistancePanel } from "../../src/components/wasserstein-1d-distance-panel";
createRoot(document.getElementById("root")!).render(<Wasserstein1dDistancePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
