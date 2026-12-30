import { createRoot } from "react-dom/client";
import { BowmanShentonNormalityPanel } from "../../src/components/bowman-shenton-normality-panel";
createRoot(document.getElementById("root")!).render(<BowmanShentonNormalityPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
