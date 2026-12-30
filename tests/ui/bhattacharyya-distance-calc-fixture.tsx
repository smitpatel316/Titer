import { createRoot } from "react-dom/client";
import { BhattacharyyaDistanceCalcPanel } from "../../src/components/bhattacharyya-distance-calc-panel";
createRoot(document.getElementById("root")!).render(<BhattacharyyaDistanceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
