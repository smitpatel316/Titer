import { createRoot } from "react-dom/client";
import { RipSeqRnaIpDialog } from "../../src/components/rip-seq-rna-ip-dialog";
createRoot(document.getElementById("root")!).render(<RipSeqRnaIpDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
