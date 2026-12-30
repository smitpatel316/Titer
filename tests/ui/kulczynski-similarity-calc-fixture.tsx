import { createRoot } from "react-dom/client";
import { KulczynskiSimilarityCalcPanel } from "../../src/components/kulczynski-similarity-calc-panel";
createRoot(document.getElementById("root")!).render(<KulczynskiSimilarityCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
