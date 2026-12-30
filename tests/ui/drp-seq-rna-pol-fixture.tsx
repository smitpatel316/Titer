import { createRoot } from "react-dom/client";
import { DrpSeqRnaPolDialog } from "../../src/components/drp-seq-rna-pol-dialog";
createRoot(document.getElementById("root")!).render(<DrpSeqRnaPolDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
