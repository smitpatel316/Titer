import { createRoot } from "react-dom/client";
import { MmdRbfTwoSamplePanel } from "../../src/components/mmd-rbf-two-sample-panel";
createRoot(document.getElementById("root")!).render(<MmdRbfTwoSamplePanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
