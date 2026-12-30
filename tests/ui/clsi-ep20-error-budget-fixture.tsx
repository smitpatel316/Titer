import { createRoot } from "react-dom/client";
import { ClsiEp20ErrorBudgetPanel } from "../../src/components/clsi-ep20-error-budget-panel";
createRoot(document.getElementById("root")!).render(<ClsiEp20ErrorBudgetPanel onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
