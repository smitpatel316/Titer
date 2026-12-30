import { createRoot } from "react-dom/client";
import { TtSeqNascentDialog } from "../../src/components/tt-seq-nascent-dialog";
createRoot(document.getElementById("root")!).render(<TtSeqNascentDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
