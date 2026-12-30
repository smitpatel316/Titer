import { createRoot } from "react-dom/client";
import { CochranArmitageExactPanel } from "../../src/components/cochran-armitage-exact-panel";
createRoot(document.getElementById("root")!).render(<CochranArmitageExactPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
