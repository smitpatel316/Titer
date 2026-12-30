import { createRoot } from "react-dom/client";
import { ClsiEp33DriftVerifyPanel } from "../../src/components/clsi-ep33-drift-verify-panel";
createRoot(document.getElementById("root")!).render(<ClsiEp33DriftVerifyPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
