import { createRoot } from "react-dom/client";
import { TeicoplaninTroughPkDialog } from "../../src/components/teicoplanin-trough-pk-dialog";
createRoot(document.getElementById("root")!).render(<TeicoplaninTroughPkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
