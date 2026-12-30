import { createRoot } from "react-dom/client";
import { McIntoshDiversityCalcPanel } from "../../src/components/mcintosh-diversity-calc-panel";
createRoot(document.getElementById("root")!).render(<McIntoshDiversityCalcPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
