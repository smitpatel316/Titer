import { createRoot } from "react-dom/client";
import { ManhattanDistanceCalcPanel } from "../../src/components/manhattan-distance-calc-panel";
createRoot(document.getElementById("root")!).render(<ManhattanDistanceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
