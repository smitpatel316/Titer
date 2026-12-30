import { createRoot } from "react-dom/client";
import { ChripSeqRnaChromatinDialog } from "../../src/components/chrip-seq-rna-chromatin-dialog";
createRoot(document.getElementById("root")!).render(<ChripSeqRnaChromatinDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
