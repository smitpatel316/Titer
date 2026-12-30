import { createRoot } from "react-dom/client";
import { DaptomycinAucPkDosingDialog } from "../../src/components/daptomycin-auc-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<DaptomycinAucPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
