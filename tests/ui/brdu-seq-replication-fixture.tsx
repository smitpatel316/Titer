import { createRoot } from "react-dom/client";
import { BrduSeqReplicationDialog } from "../../src/components/brdu-seq-replication-dialog";
createRoot(document.getElementById("root")!).render(<BrduSeqReplicationDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
