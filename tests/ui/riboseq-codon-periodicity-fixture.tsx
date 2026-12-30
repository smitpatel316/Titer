import { createRoot } from "react-dom/client";
import { RiboseqCodonPeriodicityDialog } from "../../src/components/riboseq-codon-periodicity-dialog";
createRoot(document.getElementById("root")!).render(<RiboseqCodonPeriodicityDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
