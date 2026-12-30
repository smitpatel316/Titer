import { createRoot } from "react-dom/client";
import { MedipSeqIpDialog } from "../../src/components/medip-seq-ip-dialog";
createRoot(document.getElementById("root")!).render(<MedipSeqIpDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
