import { createRoot } from "react-dom/client";
import { DripSeqRloopDialog } from "../../src/components/drip-seq-rloop-dialog";
createRoot(document.getElementById("root")!).render(<DripSeqRloopDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
