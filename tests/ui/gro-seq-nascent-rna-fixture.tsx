import { createRoot } from "react-dom/client";
import { GroSeqNascentRnaDialog } from "../../src/components/gro-seq-nascent-rna-dialog";
createRoot(document.getElementById("root")!).render(<GroSeqNascentRnaDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
