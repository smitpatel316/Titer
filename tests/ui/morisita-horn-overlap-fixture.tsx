import { createRoot } from "react-dom/client";
import { MorisitaHornOverlapPanel } from "../../src/components/morisita-horn-overlap-panel";
createRoot(document.getElementById("root")!).render(<MorisitaHornOverlapPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
