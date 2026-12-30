import { createRoot } from "react-dom/client";
import { AztreonamRenalPkpdDialog } from "../../src/components/aztreonam-renal-pkpd-dialog";
createRoot(document.getElementById("root")!).render(<AztreonamRenalPkpdDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
