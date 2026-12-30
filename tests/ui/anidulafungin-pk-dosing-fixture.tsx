import { createRoot } from "react-dom/client";
import { AnidulafunginPkDosingDialog } from "../../src/components/anidulafungin-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<AnidulafunginPkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
