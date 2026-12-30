import { createRoot } from "react-dom/client";
import { HmedipSeq5hmcDialog } from "../../src/components/hmedip-seq-5hmc-dialog";
createRoot(document.getElementById("root")!).render(<HmedipSeq5hmcDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
