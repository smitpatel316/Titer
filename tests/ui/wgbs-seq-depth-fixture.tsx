import { createRoot } from "react-dom/client";
import { WgbsSeqDepthDialog } from "../../src/components/wgbs-seq-depth-dialog";
createRoot(document.getElementById("root")!).render(<WgbsSeqDepthDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
