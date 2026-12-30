import { createRoot } from "react-dom/client";
import { ClsiEp08LinearityCheckPanel } from "../../src/components/clsi-ep08-linearity-check-panel";
createRoot(document.getElementById("root")!).render(<ClsiEp08LinearityCheckPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
