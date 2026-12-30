import { createRoot } from "react-dom/client";
import { CageseqTssEnrichmentDialog } from "../../src/components/cageseq-tss-enrichment-dialog";
createRoot(document.getElementById("root")!).render(<CageseqTssEnrichmentDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
