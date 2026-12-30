import { createRoot } from "react-dom/client";
import { ChebyshevDistanceCalcPanel } from "../../src/components/chebyshev-distance-calc-panel";
createRoot(document.getElementById("root")!).render(<ChebyshevDistanceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
