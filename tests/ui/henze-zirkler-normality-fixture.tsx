import { createRoot } from "react-dom/client";
import { HenzeZirklerNormalityPanel } from "../../src/components/henze-zirkler-normality-panel";
createRoot(document.getElementById("root")!).render(<HenzeZirklerNormalityPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
