import { createRoot } from "react-dom/client";
import { EclipSeqInputDialog } from "../../src/components/eclip-seq-input-dialog";
createRoot(document.getElementById("root")!).render(<EclipSeqInputDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
