import { createRoot } from "react-dom/client";
import { ClindamycinPkDosingDialog } from "../../src/components/clindamycin-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<ClindamycinPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
