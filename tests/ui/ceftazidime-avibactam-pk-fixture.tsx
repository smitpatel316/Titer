import { createRoot } from "react-dom/client";
import { CeftazidimeAvibactamPkDialog } from "../../src/components/ceftazidime-avibactam-pk-dialog";
createRoot(document.getElementById("root")!).render(<CeftazidimeAvibactamPkDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
