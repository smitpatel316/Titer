import { createRoot } from "react-dom/client";
import { HellingerDistanceCalcPanel } from "../../src/components/hellinger-distance-calc-panel";
createRoot(document.getElementById("root")!).render(<HellingerDistanceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
