import { createRoot } from "react-dom/client";
import { SimpsonEvennessCalcPanel } from "../../src/components/simpson-evenness-calc-panel";
createRoot(document.getElementById("root")!).render(<SimpsonEvennessCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
