import { createRoot } from "react-dom/client";
import { EthambutolPyrazinamidePkDialog } from "../../src/components/ethambutol-pyrazinamide-pk-dialog";
createRoot(document.getElementById("root")!).render(<EthambutolPyrazinamidePkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
