import { createRoot } from "react-dom/client";
import { RoystonMvnNormalityPanel } from "../../src/components/royston-mvn-normality-panel";
createRoot(document.getElementById("root")!).render(<RoystonMvnNormalityPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
