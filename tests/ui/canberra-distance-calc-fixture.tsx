import { createRoot } from "react-dom/client";
import { CanberraDistanceCalcPanel } from "../../src/components/canberra-distance-calc-panel";
createRoot(document.getElementById("root")!).render(<CanberraDistanceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
