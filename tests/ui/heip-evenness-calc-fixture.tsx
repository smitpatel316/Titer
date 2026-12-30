import { createRoot } from "react-dom/client";
import { HeipEvennessCalcPanel } from "../../src/components/heip-evenness-calc-panel";
createRoot(document.getElementById("root")!).render(<HeipEvennessCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
