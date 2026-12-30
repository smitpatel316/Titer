import { createRoot } from "react-dom/client";
import { RrbsSeqDigestDialog } from "../../src/components/rrbs-seq-digest-dialog";
createRoot(document.getElementById("root")!).render(<RrbsSeqDigestDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
