import { createRoot } from "react-dom/client";
import { GoodTuringCoveragePanel } from "../../src/components/good-turing-coverage-panel";
createRoot(document.getElementById("root")!).render(<GoodTuringCoveragePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
