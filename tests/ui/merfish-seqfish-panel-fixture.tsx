import { createRoot } from "react-dom/client";
import { MerfishSeqfishPanelDialog } from "../../src/components/merfish-seqfish-panel-dialog";
createRoot(document.getElementById("root")!).render(<MerfishSeqfishPanelDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
