import { createRoot } from "react-dom/client";
import { ProSeqRunonDialog } from "../../src/components/pro-seq-runon-dialog";
createRoot(document.getElementById("root")!).render(<ProSeqRunonDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
