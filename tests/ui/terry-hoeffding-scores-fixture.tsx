import { createRoot } from "react-dom/client";
import { TerryHoeffdingScoresPanel } from "../../src/components/terry-hoeffding-scores-panel";
createRoot(document.getElementById("root")!).render(<TerryHoeffdingScoresPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
