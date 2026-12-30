import { createRoot } from "react-dom/client";
import { DoxycyclinePkDosingDialog } from "../../src/components/doxycycline-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<DoxycyclinePkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
