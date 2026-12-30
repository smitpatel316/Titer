import { createRoot } from "react-dom/client";
import { TotalVariationDistancePanel } from "../../src/components/total-variation-distance-panel";
createRoot(document.getElementById("root")!).render(<TotalVariationDistancePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
