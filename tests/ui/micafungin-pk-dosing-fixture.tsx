import { createRoot } from "react-dom/client";
import { MicafunginPkDosingDialog } from "../../src/components/micafungin-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<MicafunginPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
