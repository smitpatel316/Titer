import { createRoot } from "react-dom/client";
import { FlucytosineTdmPkDialog } from "../../src/components/flucytosine-tdm-pk-dialog";
createRoot(document.getElementById("root")!).render(<FlucytosineTdmPkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
