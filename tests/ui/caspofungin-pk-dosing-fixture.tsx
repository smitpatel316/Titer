import { createRoot } from "react-dom/client";
import { CaspofunginPkDosingDialog } from "../../src/components/caspofungin-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<CaspofunginPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
