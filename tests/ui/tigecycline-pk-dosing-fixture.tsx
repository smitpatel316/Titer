import { createRoot } from "react-dom/client";
import { TigecyclinePkDosingDialog } from "../../src/components/tigecycline-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<TigecyclinePkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
