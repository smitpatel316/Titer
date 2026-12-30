import { createRoot } from "react-dom/client";
import { ParClipT2cDialog } from "../../src/components/par-clip-t2c-dialog";
createRoot(document.getElementById("root")!).render(<ParClipT2cDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
