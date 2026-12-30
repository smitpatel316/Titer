import { createRoot } from "react-dom/client";
import { TrimethoprimSmxPkDialog } from "../../src/components/trimethoprim-smx-pk-dialog";
createRoot(document.getElementById("root")!).render(<TrimethoprimSmxPkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
