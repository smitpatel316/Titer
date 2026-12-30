import { createRoot } from "react-dom/client";
import { GehanBreslowWilcoxonPanel } from "../../src/components/gehan-breslow-wilcoxon-panel";
createRoot(document.getElementById("root")!).render(<GehanBreslowWilcoxonPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
