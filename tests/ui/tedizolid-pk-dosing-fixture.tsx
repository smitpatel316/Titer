import { createRoot } from "react-dom/client";
import { TedizolidPkDosingDialog } from "../../src/components/tedizolid-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<TedizolidPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
