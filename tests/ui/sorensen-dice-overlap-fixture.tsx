import { createRoot } from "react-dom/client";
import { SorensenDiceOverlapPanel } from "../../src/components/sorensen-dice-overlap-panel";
createRoot(document.getElementById("root")!).render(<SorensenDiceOverlapPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
