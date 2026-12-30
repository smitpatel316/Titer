import { createRoot } from "react-dom/client";
import { Jackknife1RichnessEstPanel } from "../../src/components/jackknife1-richness-est-panel";
createRoot(document.getElementById("root")!).render(<Jackknife1RichnessEstPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
