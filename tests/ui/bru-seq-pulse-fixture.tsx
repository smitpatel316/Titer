import { createRoot } from "react-dom/client";
import { BruSeqPulseDialog } from "../../src/components/bru-seq-pulse-dialog";
createRoot(document.getElementById("root")!).render(<BruSeqPulseDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
