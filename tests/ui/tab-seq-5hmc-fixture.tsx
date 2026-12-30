import { createRoot } from "react-dom/client";
import { TabSeq5hmcDialog } from "../../src/components/tab-seq-5hmc-dialog";
createRoot(document.getElementById("root")!).render(<TabSeq5hmcDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
