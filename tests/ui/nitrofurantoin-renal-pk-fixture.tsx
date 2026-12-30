import { createRoot } from "react-dom/client";
import { NitrofurantoinRenalPkDialog } from "../../src/components/nitrofurantoin-renal-pk-dialog";
createRoot(document.getElementById("root")!).render(<NitrofurantoinRenalPkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
