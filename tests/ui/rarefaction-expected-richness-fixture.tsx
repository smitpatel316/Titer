import { createRoot } from "react-dom/client";
import { RarefactionExpectedRichnessPanel } from "../../src/components/rarefaction-expected-richness-panel";
createRoot(document.getElementById("root")!).render(<RarefactionExpectedRichnessPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
