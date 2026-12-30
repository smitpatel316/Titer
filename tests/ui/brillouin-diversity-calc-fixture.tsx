import { createRoot } from "react-dom/client";
import { BrillouinDiversityCalcPanel } from "../../src/components/brillouin-diversity-calc-panel";
createRoot(document.getElementById("root")!).render(<BrillouinDiversityCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
