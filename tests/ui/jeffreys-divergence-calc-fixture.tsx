import { createRoot } from "react-dom/client";
import { JeffreysDivergenceCalcPanel } from "../../src/components/jeffreys-divergence-calc-panel";
createRoot(document.getElementById("root")!).render(<JeffreysDivergenceCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
