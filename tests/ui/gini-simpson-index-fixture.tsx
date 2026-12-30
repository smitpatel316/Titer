import { createRoot } from "react-dom/client";
import { GiniSimpsonIndexPanel } from "../../src/components/gini-simpson-index-panel";
createRoot(document.getElementById("root")!).render(<GiniSimpsonIndexPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
