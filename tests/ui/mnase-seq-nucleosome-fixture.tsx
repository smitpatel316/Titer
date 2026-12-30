import { createRoot } from "react-dom/client";
import { MnaseSeqNucleosomeDialog } from "../../src/components/mnase-seq-nucleosome-dialog";
createRoot(document.getElementById("root")!).render(<MnaseSeqNucleosomeDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
