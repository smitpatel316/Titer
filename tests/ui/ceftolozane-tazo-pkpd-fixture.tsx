import { createRoot } from "react-dom/client";
import { CeftolozaneTazoPkpdDialog } from "../../src/components/ceftolozane-tazo-pkpd-dialog";
createRoot(document.getElementById("root")!).render(<CeftolozaneTazoPkpdDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
