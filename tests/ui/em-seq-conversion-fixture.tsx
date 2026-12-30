import { createRoot } from "react-dom/client";
import { EmSeqConversionDialog } from "../../src/components/em-seq-conversion-dialog";
createRoot(document.getElementById("root")!).render(<EmSeqConversionDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
