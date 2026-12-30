import { createRoot } from "react-dom/client";
import { MetronidazolePkDosingDialog } from "../../src/components/metronidazole-pk-dosing-dialog";
createRoot(document.getElementById("root")!).render(<MetronidazolePkDosingDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
