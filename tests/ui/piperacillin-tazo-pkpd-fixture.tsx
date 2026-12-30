import { createRoot } from "react-dom/client";
import { PiperacillinTazoPkpdDialog } from "../../src/components/piperacillin-tazo-pkpd-dialog";
createRoot(document.getElementById("root")!).render(<PiperacillinTazoPkpdDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
