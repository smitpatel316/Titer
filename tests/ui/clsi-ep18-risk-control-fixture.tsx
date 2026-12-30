import { createRoot } from "react-dom/client";
import { ClsiEp18RiskControlPanel } from "../../src/components/clsi-ep18-risk-control-panel";
createRoot(document.getElementById("root")!).render(<ClsiEp18RiskControlPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
