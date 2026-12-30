import { createRoot } from "react-dom/client";
import { FidaxomicinPkDosingDialog } from "../../src/components/fidaxomicin-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<FidaxomicinPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
