import { createRoot } from "react-dom/client";
import { SlamSeqT2cDialog } from "../../src/components/slam-seq-t2c-dialog";
createRoot(document.getElementById("root")!).render(<SlamSeqT2cDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
