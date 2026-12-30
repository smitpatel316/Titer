import { createRoot } from "react-dom/client";
import { CamargoEvennessCalcPanel } from "../../src/components/camargo-evenness-calc-panel";
createRoot(document.getElementById("root")!).render(<CamargoEvennessCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
