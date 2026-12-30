import { createRoot } from "react-dom/client";
import { CefepimePkpdFtMicDialog } from "../../src/components/cefepime-pkpd-ft-mic-dialog";
createRoot(document.getElementById("root")!).render(<CefepimePkpdFtMicDialog open onClose={() => {}} onCreateTable={(t) => { document.getElementById("created")!.textContent = t.columns.join(","); }} />);
