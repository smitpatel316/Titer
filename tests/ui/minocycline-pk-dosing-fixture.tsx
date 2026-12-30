import { createRoot } from "react-dom/client";
import { MinocyclinePkDosingDialog } from "../../src/components/minocycline-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<MinocyclinePkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
