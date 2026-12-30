import { createRoot } from "react-dom/client";
import { PetoPrenticeLogrankPanel } from "../../src/components/peto-prentice-logrank-panel";
createRoot(document.getElementById("root")!).render(<PetoPrenticeLogrankPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
