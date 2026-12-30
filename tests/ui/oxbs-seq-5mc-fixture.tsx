import { createRoot } from "react-dom/client";
import { OxbsSeq5mcDialog } from "../../src/components/oxbs-seq-5mc-dialog";
createRoot(document.getElementById("root")!).render(<OxbsSeq5mcDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
