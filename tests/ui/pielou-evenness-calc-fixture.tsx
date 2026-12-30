import { createRoot } from "react-dom/client";
import { PielouEvennessCalcPanel } from "../../src/components/pielou-evenness-calc-panel";
createRoot(document.getElementById("root")!).render(<PielouEvennessCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
