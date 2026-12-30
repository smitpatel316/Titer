import { createRoot } from "react-dom/client";
import { ErtapenemRenalPkpdDialog } from "../../src/components/ertapenem-renal-pkpd-dialog";
createRoot(document.getElementById("root")!).render(<ErtapenemRenalPkpdDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
