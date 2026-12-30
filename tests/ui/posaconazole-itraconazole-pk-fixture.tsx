import { createRoot } from "react-dom/client";
import { PosaconazoleItraconazolePkDialog } from "../../src/components/posaconazole-itraconazole-pk-dialog";
createRoot(document.getElementById("root")!).render(<PosaconazoleItraconazolePkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
