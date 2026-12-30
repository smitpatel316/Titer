import { createRoot } from "react-dom/client";
import { BergerParkerDominancePanel } from "../../src/components/berger-parker-dominance-panel";
createRoot(document.getElementById("root")!).render(<BergerParkerDominancePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
